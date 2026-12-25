# Enquiry replies: staff answer the client from Bid admin

Status: proposed, for owner approval. No code in this change.

## 1. The problem

Clients can already answer an enquiry by email. Their reply is filed on the thread through the
per-thread `Reply-To`, the Postmark inbound webhook and the held-email review
([Postmark inbound](../integrations/postmark-inbound.md)). Staff read it in Bid admin ›
Enquiries › one enquiry, in the **Replies** section.

Staff still answer from their own mail. So:

- the answer is not on the record, and a colleague cannot see what was said;
- the client's next reply goes to the staff member's mailbox, not back to the thread;
- the enquiry stays **Client replied** until someone moves it by hand;
- nobody can tell if the answer was delivered or bounced.

The parts are there. `marketing_enquiry_message` already has `direction = 'outbound'`,
`sent_by_user_id` and `outbox_id`. The inbound matcher already looks up outbound rows by the
Postmark message id quoted in `In-Reply-To` / `References`
(`drizzle-enquiry-inbound.repository.ts`). The Postmark sender already sets a per-thread
`ReplyTo` from the `replyTo` var (`postmark-email.sender.ts`). Nothing writes an outbound row yet.

This doc decides how staff send a reply from the enquiry page.

## 2. Decisions, in one line each

| # | Decision | Recommended |
|---|---|---|
| SR1 | Who may send | Whoever may work the enquiry: `ENQUIRY_ASSIGN_ACCESS` (admin, `support.respond`, `private_sale.manage`), plus read access to that enquiry's kind. New named requirement `ENQUIRY_REPLY_ACCESS`, same set |
| SR2 | Composer format | Plain text. Line breaks kept. Links made clickable in the email. No bold, lists or HTML. 5,000 characters at most |
| SR3 | Templates and snippets | Not in the first release. Later: a short fixed list of snippets in code, inserted as editable text |
| SR4 | Attachments | None. Staff link to a public page (lot, sale, terms) instead |
| SR5 | From, Reply-To, stream | From `lax bid <enquiries@mail.lax.bid>` (the bid product From). Reply-To the thread's own address. Transactional stream. Only to the enquiry's address; never typed, no CC or BCC |
| SR6 | Signature and legal entity | Fixed signature: staff first name, team name, "lax bid". Standard footer: "lax bid is operated by London Auction Xchange LTD." with registered office. Staff cannot edit either |
| SR7 | Threading | Postmark sets `Message-ID`. We set `In-Reply-To` and `References` to the client's latest message. Subject `Re: Your enquiry (<reference>)` for the whole thread |
| SR8 | Outbox, retries, status | Message row and outbox row in one transaction. Existing outbox: 5 attempts, exponential from 30s. Each message shows Sending, Sent, Delivered, Bounced, Blocked or Not sent |
| SR9 | Status change | Queuing a reply moves New / In progress / Client replied to **Waiting on client** and clears "Client replied". Converted stays converted. Closed cannot be answered |
| SR10 | Audit and erasure | Event `marketing_enquiry.reply_sent` with ids and counts only. Erasure scrubs outbound bodies too, and drafts |
| SR11 | Rate limits and abuse | 20 replies per person per 10 minutes, 5 per thread per 10 minutes. Suppressed addresses are not mailed. Server builds every header |
| SR12 | Drafts and two staff at once | One server-side draft per person per enquiry, saved as you type. Others see "Sam is writing a reply". Send checks the thread has not changed |
| SR13 | What the client sees | A plain email from lax bid: the answer, the signature, a short quote of their last message, and "Reply to this email". Nothing in the lax account yet |
| SR14 | Failure states | Each has its own words and next step (section 7) |
| SR15 | Accessibility | Labelled field, live status, keyboard send with confirmation, no colour-only status |
| SR16 | Light, dark and 375px | Every state shot in all three. Composer stacks below the thread at 375px |
| SR17 | Turning it on | Flag `ENQUIRY_STAFF_REPLIES_ENABLED`, off by default. Needs `ENQUIRY_INBOUND_REPLIES_ENABLED` on |

## 3. The decisions

### SR1. Who may send

Recommended: the same people who may work the enquiry today (`canWork` in
`enquiry-access.ts`, `ENQUIRY_ASSIGN_ACCESS` in the API). Add `ENQUIRY_REPLY_ACCESS` as its own
named requirement with the same set, so it can change later without touching assignment.

- A private sale enquiry also needs private sale read access, as for reading it today.
- `enquiries.private_sale.read` alone stays view only. They see the thread, not the composer.
- The API checks the requirement on every send. Hiding the composer is not the check.
- Erased enquiries and closed enquiries cannot be answered (SR9).

Not chosen: a new reply-only role. Nobody has asked for one, and a reader who cannot work the
enquiry should not speak for lax bid.

### SR2. Composer format

Recommended: plain text.

- One `textarea`, grows to 12 lines, then scrolls.
- The email keeps line breaks and turns `https://` links into links. Nothing else is parsed.
- 5,000 characters at most. A counter shows from 4,500.
- The subject is not editable (SR7).

Why: the client's replies are stored as plain text already. Plain text on both sides keeps the
thread readable, keeps the HTML email simple, and leaves nothing to sanitise.

### SR3. Templates and snippets

Recommended: none in the first release. Staff write each answer.

Later, if asked for: a short list (at most 8) of snippets kept in code, in the copy file, reviewed
like any copy. An **Insert snippet** menu puts the text at the cursor; staff then edit it. No
staff-editable library: it needs its own permissions, review and audit.

### SR4. Attachments

Recommended: no attachments.

- Inbound attachments are metadata only today. Sending files would make us store and scan them.
- Staff link to a public page instead: the lot, the sale, the terms.
- Condition reports and invoices already go out through their own emails.

### SR5. From, Reply-To and stream

Recommended:

- **From:** the bid product From (`EMAIL_FROM_BY_PRODUCT.bid`), display name `lax bid`. Not the
  staff member's name: a personal name on a shared sender reads like spoofing.
- **Reply-To:** the thread's own address from `EnquiryReplyAddresses.addressFor(enquiryId)`. The
  client's answer files back on the thread. The sender already prefers the `replyTo` var.
- **To:** `marketing_enquiry.email`, read by the server. The request has no address field.
- **No CC or BCC.** Staff who need a colleague use assignment, not copies.
- **Stream:** transactional. This is a one-to-one answer, not marketing. No unsubscribe header.

### SR6. Signature and legal entity

Recommended: a fixed signature the server adds.

```
Sam
Client services, lax bid
```

- First name from the staff profile. Team from the staff role label. Never a surname, phone or
  direct email.
- Footer from the shared email layout: "lax bid is operated by London Auction Xchange LTD.",
  registered office, phone, support address, privacy link.
- Staff cannot edit the signature or footer. The preview shows both.

### SR7. Threading

Recommended:

- Postmark sets the `Message-ID`. We keep its `MessageID` in `email_outbox.message_id`, as now.
  The inbound matcher already finds the thread from it.
- `In-Reply-To`: the RFC `Message-ID` of the client's latest message on the thread. Fall back to
  the acknowledgement's id when the client has not written since.
- `References`: the acknowledgement's id, then each message id on the thread, oldest first, at
  most 10.
- To do this we store the client's `Message-ID` header on inbound rows (new column
  `rfc_message_id`). Today only Postmark's inbound id is kept.
- Subject: `Re: Your enquiry (<reference>)` for every reply. It matches the acknowledgement, so
  mail clients group it.
- The sender accepts `inReplyTo` and `references` vars only when each value is a single
  `<…@…>` id with no spaces, commas or line breaks.

### SR8. Outbox, retries and delivery status

Recommended:

- One transaction writes the `marketing_enquiry_message` row (`direction = 'outbound'`,
  `sent_by_user_id`, subject, body) and the `email_outbox` row, and links them by `outbox_id`.
- Idempotency key `enquiry-reply:<message id>`. The browser makes the message id once per
  send, so a double click or a retried request queues one email.
- Retries use the outbox as it is: 5 attempts, exponential from 30 seconds.
- Status per message comes from the outbox and Postmark events. Nothing new is stored:

| Shown | From |
|---|---|
| Sending | outbox `pending` or `sending` |
| Sent | outbox `sent`, no event yet |
| Delivered | `email_event` `delivered`, `open`, `click` or `complaint` (see below) |
| Bounced | `email_event` `bounce` (hard) |
| Delayed | `email_event` `soft_bounce` |
| Blocked | outbox `suppressed` (the address bounced or complained before) |
| Not sent | outbox `failed` after 5 attempts, and the provider accepted none (no provider message id) |

- **Delivered** counts only the reports that show the email reached the inbox: `delivered`,
  `open`, `click` and `complaint` (a complaint is only made about mail that arrived). An
  `unsubscribe` is not evidence of delivery. A hard `bounce` wins over every other report. A failed
  row that carries a provider message id was accepted, so it takes its status from the reports
  (Sent when there are none), never Not sent.
- A spam **complaint** after delivery still shows **Delivered**, while the address is now
  suppressed, so the next reply to it is Blocked. The composer and thread copy (step 6) must say so
  where it matters, for example "Delivered, but the client reported it as spam; their address is
  now blocked".

- **Not sent** has **Try again**: `POST /admin/enquiries/:id/replies/:messageId/retry`, with no
  body. It re-queues the same outbox row (pending, attempts from zero) with the text and address it
  was queued with, so a retry cannot change what is sent or to whom. It follows the send's rules:
  same flag, access, per-enquiry checks (not closed, not erased), rate limits, and the thread's
  reply address must still be valid (SR17). It applies to an outbound reply on that enquiry whose
  outbox row is `failed` only; a repeat while the row is queued answers the same and changes
  nothing; any other state is refused (409 `reply_not_retryable`). Each retry writes
  `marketing_enquiry.reply_retried` (ids only). **Blocked** and **Bounced**
  do not: the address is the problem, and staff should phone.
- Delivery events must be on for the transactional stream in Postmark. They are today, for
  suppression.

### SR9. Status changes

Recommended: queuing the reply (not delivery) changes the status, in the same transaction.

| Before | After |
|---|---|
| New | Waiting on client |
| In progress | Waiting on client |
| Waiting on client (Client replied) | Waiting on client, "Client replied" cleared |
| Converted | Converted, "Client replied" cleared |
| Closed | Cannot send. "Reopen to reply" |

- The first response time is derived from the earliest outbound message on the thread, not stored. Queuing the first reply meets the reply-by badge by existing; nothing extra is written for it.
- An unassigned enquiry is assigned to the sender. The event says so.
- If the email is later **Not sent**, **Blocked** or **Bounced**, the status does not change back.
  The thread shows the problem at the top (section 7) instead.

### SR10. Audit and erasure

Recommended:

- New event `marketing_enquiry.reply_sent`: enquiry id, message id, outbox id, sender user id,
  body length, status before and after. Never the body or the address. Add it to the domain
  event PII allowlist with those keys only.
- `marketing_enquiry.status_changed` and `.assigned` are written as today when SR9 changes them.
- Erasure (`anonymise-enquiries.ts`) scrubs inbound bodies only today. It must scrub outbound
  bodies and subjects too: staff answers quote and name the client. Drafts are deleted. The
  outbox `vars` are cleared for those rows, not left to the 30-day purge.
- Logs carry outcome and ids only.

### SR11. Rate limits and abuse

Recommended:

- 20 replies per staff member per 10 minutes. 5 per thread per 10 minutes. Over that: 429 and
  "Too many replies. Wait a few minutes."
- The recipient is always the enquiry's address. The API has no way to name another.
- Every header is built on the server. Body text goes only into the body. The subject is fixed.
- Suppressed addresses are not mailed (the outbox does this already).
- An enquiry closed as **spam** cannot be reopened to reply without a confirmation.
- A compromised staff account can only mail people who already wrote to us, at a low rate, from
  a fixed sender. That is the limit of the damage.

### SR12. Drafts and two staff at once

Recommended:

- New table `marketing_enquiry_reply_draft`: enquiry id, user id, body, updated at. One row per
  person per enquiry. Saved 1 second after typing stops. Deleted on send. Deleted after 30 days.
- Not browser storage: a reply names the client, and staff machines are shared.
- Others on the page see "Sam is writing a reply · saved 2 minutes ago". They can still write.
- Send carries the id of the newest message the sender saw. If the thread has a newer message
  (a colleague's reply or the client's), the API answers 409. The page shows the new message and
  asks: **Send anyway** or **Keep editing**.

### SR13. What the client sees

```
From:     lax bid <enquiries@mail.lax.bid>
Reply-To: replies+<thread>-<proof>@inbound.<domain>
Subject:  Re: Your enquiry (E-1042)

Hello Alex,

Thank you for your patience. The work is still available.
The condition report is on the lot page:
https://lax.bid/lot/untitled-blue/…

Sam
Client services, lax bid

────────
On 12 Dec you wrote:
> Is the frame original? Could I see it on Thursday?

Reply to this email to answer. Your reference is E-1042.
lax bid is operated by London Auction Xchange LTD. Registered office: …
Privacy notice
```

- Greeting from the enquiry name, the server adds it.
- The quote is the client's latest message, at most 1,000 characters. They see what we answer.
- Same layout as the acknowledgement. Light only, as every email.
- Nothing shows in the lax account. Enquiries are not in the account yet.

### SR14. Failure states

See section 7.

### SR15. Accessibility

- The field has a visible label, "Reply to Alex". The hint and counter are tied by
  `aria-describedby`.
- **Send** is a real button. Ctrl/Cmd+Enter opens the same confirmation; it never sends on its own.
- After send, focus moves to the new message. A polite live region says "Reply queued".
- Status uses words and an icon, never colour alone. Bounced and Not sent are also announced.
- The thread is a list. Each message says who, direction and time in text.
- Touch targets 44px at 375px. Focus ring as the kit.

### SR16. Light, dark and 375px

- Kit `MessageThread` and `Section` only. Every colour from staff tokens.
- At 375px the composer sits under the thread, full width. Send and Preview stack.
- Screenshots for each: empty thread, composer with text, confirmation, sending, delivered,
  bounced, not sent, conflict, closed, view only. Light, dark and 375px.

### SR17. Turning it on

- `ENQUIRY_STAFF_REPLIES_ENABLED`, off by default. With it off, the page is as today.
- The API refuses to start with it on and `ENQUIRY_INBOUND_REPLIES_ENABLED` off. Otherwise the
  client's answer would go to the old shared address and not reach the thread.

## 4. Staff view: the thread

```
Replies                                             3 messages
──────────────────────────────────────────────────────────────
● Client replied · 2 hours ago

 Alex Morgan · via email · 12 Dec, 09:14
 Is the frame original? Could I see it on Thursday?

        Sam (you) · 12 Dec, 11:02                 ✓ Delivered
        Thank you for your patience. The work is still
        available. The condition report is on the lot page:
        https://lax.bid/lot/untitled-blue/…

 Alex Morgan · via email · 13 Dec, 08:40
 Thursday at 2pm is perfect.

        Jo · 13 Dec, 08:55                       ⚠ Bounced
        Thursday at 2pm is booked. See you then.
        This email bounced. Phone the client instead.
──────────────────────────────────────────────────────────────
```

- Client messages on the left, staff on the right, as the kit thread.
- Each staff message shows its status (SR8) in words.

## 5. Staff view: the composer

```
Reply to Alex                                 Jo is writing a reply
┌────────────────────────────────────────────────────────────┐
│ Hello Alex,  (added for you)                                │
│                                                            │
│ Thursday at 2pm is booked. See you then.▌                  │
│                                                            │
└────────────────────────────────────────────────────────────┘
Plain text. Your signature and our footer are added.   312 / 5,000
Draft saved

To   alex@…  (the address on this enquiry)
     Sends as lax bid. Their answer comes back to this thread.

[ Preview ]                                     [ Send reply ]
```

Confirmation, opened by **Send reply** or Ctrl/Cmd+Enter:

```
┌ Send this reply? ─────────────────────────────────────────┐
│ To Alex Morgan, alex@…                                    │
│ Subject  Re: Your enquiry (E-1042)                    │
│                                                           │
│ The enquiry moves to Waiting on client.                   │
│                                                           │
│                        [ Keep editing ]  [ Send reply ]   │
└───────────────────────────────────────────────────────────┘
```

Conflict (SR12):

```
┌ The thread changed ───────────────────────────────────────┐
│ Alex replied at 08:52, after you started.                 │
│ "Actually, could we make it Friday?"                      │
│                                                           │
│                       [ Keep editing ]  [ Send anyway ]   │
└───────────────────────────────────────────────────────────┘
```

View only and closed:

```
Reply to Alex
You can read this thread. Replying needs enquiry work access.

Reply to Alex
This enquiry is closed. [ Reopen to reply ]
```

## 6. Data

- `marketing_enquiry_message`: no new columns for outbound. Add `rfc_message_id` (text, inbound
  only, at most 255 characters) for SR7. Scrubbed on erasure.
- New `marketing_enquiry_reply_draft` (SR12). `api_app` reads and writes. The worker deletes
  rows older than 30 days in an existing daily job.
- New email template `bid-enquiry-reply` with vars: reference, recipient name, body, signature
  name and team, quoted text and date, `replyTo`, `inReplyTo`, `references`.
- `email_outbox.vars` holds the body for 30 days, then the existing purge clears it.

## 7. Failure states

| State | What staff see | Next step |
|---|---|---|
| Validation: empty, or over 5,000 | Inline under the field | Fix the text |
| No permission (403) | "You can no longer reply to this enquiry." Composer turns view only | Ask a lead |
| Closed or erased meanwhile (409) | "This enquiry was closed." / "This enquiry was erased." | Reopen, or nothing |
| Thread changed (409) | Conflict dialog (section 5) | Read, then send or edit |
| Rate limited (429) | "Too many replies. Wait a few minutes." Text kept | Wait |
| Network or 5xx | "Your reply was not sent. Your text is kept." **Try again** reuses the same message id | Try again |
| Draft save failed | "Draft not saved" next to the counter. Typing goes on | None; it retries |
| Not sent (outbox failed) | On the message, and a banner on the thread | **Try again** |
| Blocked (suppressed) | "Not sent: this address bounced before." | Phone the client |
| Bounced | "This email bounced. Phone the client instead." | Phone the client |
| Delayed (soft bounce) | "Delayed. Postmark is still trying." | Wait |

The text in the composer is never lost on a failure. Banners on the thread stay until a later
reply is delivered.

## 8. Build, smallest safe steps

1. **Capability and flag** (types, api env): `ENQUIRY_REPLY_ACCESS`,
   `ENQUIRY_STAFF_REPLIES_ENABLED` and the start-up check (SR17). Tests for the access matrix.
2. **Data** (db, persistence): `rfc_message_id` on inbound rows and the inbound service storing
   it; the draft table and its purge; erasure scrubbing outbound bodies, drafts and outbox vars
   (SR10). Grants probed. Rollback SQL.
3. **Email** (email, worker): `bid-enquiry-reply` template with signature and London Auction
   Xchange LTD footer; the sender accepting `inReplyTo` and `references` with strict checks
   (SR7). Render snapshot tests, header injection tests.
4. **Send path** (api): `POST /admin/enquiries/:id/replies` with the client message id, the
   last-seen message id and the body. Access, state, conflict, rate limits, one transaction for
   message, outbox, status, assignment and events. `POST …/replies/:messageId/retry` for
   **Not sent** only. **Security review required**: access on every call, no recipient or header
   from the request, idempotency, rate limits, erasure, logs and events free of PII.
5. **Delivery status** (api, persistence): the thread view reads each outbound message's status
   from the outbox and Postmark events (SR8).
6. **Composer and thread** (web, Bid admin): composer, preview, confirmation, conflict, statuses,
   failure states, view only and closed. Screenshots light, dark and 375px (SR16). Axe check.
7. **Drafts and presence** (api, web): save as you type, "is writing a reply" (SR12).
8. **Later, if asked:** snippets (SR3).

Each PR: independent review, green CI, screenshots opened where there is UI, merged to main,
checked on test with a real enquiry: send, see Delivered, reply from the client's mailbox, see it
file back on the thread and the status move to Client replied.

## 9. Release

Release is rebuilt from main, never cherry-picked. The flag stays off on live until the owner
has sent and received a test thread on test. The push to release waits for the owner's go.

## 10. Open questions, with the recommended answer

- **Q1. Should the From show the staff member's name ("Sam at lax bid")?** Recommended: no. The
  signature names them; the From stays the brand (SR5).
- **Q2. Should staff be able to send a first message to a client who has not written?**
  Recommended: no. Replies only, on an existing enquiry.
- **Q3. Should replies show in the client's lax account?** Recommended: not now. Revisit with
  enquiries in the account.
