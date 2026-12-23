# Staff refunds that finance must settle

A staff refund is made at Stripe first and then recorded on the payment. When the record cannot
take it, the refund is written to `payment_refund_reconcile` and, either way, logged in full
(`refund_db_persist_failed` or `refund_not_recordable`, with payment id, Stripe refund id, amount,
who made it and the seller entity). Nothing is repaired automatically.

## Refunds waiting for finance

Rows that stopped (out of attempts, or flagged as not recordable) and are not reconciled:

```sql
SELECT r.payment_id, r.stripe_refund_id, r.payload->>'amount' AS amount, r.last_error, r.updated_at
FROM payment_refund_reconcile r
WHERE r.reconciled_at IS NULL
ORDER BY r.updated_at;
```

If a log line `refund_reconcile_queue_failed` exists, the queue could not take that refund (a
different refund already held the payment's row while the old one-row-per-payment key existed, or
the write failed). The `refund_db_persist_failed` or `refund_not_recordable` line just before it
holds everything needed to settle it by hand.

## Payments marked refunded that were only partly refunded

Before part staff refunds were fixed, a part refund marked the payment `refunded`, which hid the
rest from the Refund action. Read-only query to find them; review each one and settle by hand:

```sql
SELECT p.id, p.amount, COALESCE(SUM(pr.amount_pence), 0) AS refunded_pence,
       round(p.amount * 100)::bigint - COALESCE(SUM(pr.amount_pence), 0) AS left_pence
FROM payment p
LEFT JOIN payment_refund pr ON pr.payment_id = p.id AND pr.currency = 'GBP'
WHERE p.status = 'refunded'
GROUP BY p.id, p.amount
HAVING COALESCE(SUM(pr.amount_pence), 0) > 0
   AND COALESCE(SUM(pr.amount_pence), 0) < round(p.amount * 100)::bigint
ORDER BY left_pence DESC;
```

Payments with no refund rows at all (older refunds) are excluded on purpose; a payment whose
refunds add up to less than its amount may also be a refund of held money from a part bank
transfer, so check what arrived (`transfer_received_pence`) before treating the difference as owed.
