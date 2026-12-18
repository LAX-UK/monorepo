# Contact enquiries (LAX Bid)

Messages sent through the public contact form (`/contact`, every intent: general, buying, selling,
private sale, press, shipping, purchase problem when signed out) are stored in the Bid database and
worked by client services.

## How an enquiry travels

1. The web action checks the honeypot, validates the form and applies its per-address limit
   (4 per minute), then calls `POST /contact-enquiries` on the API.
2. The API limits per client address (5 per minute, 30 per day), validates the message with
   `enquiryIntakeSchema` and stores it in `marketing_enquiry` (status `new`) with a reference
   (`E-1001` upwards). The schema has one path per `intent`: `general`, `private_sale_sell`,
   `private_sale_buy` and `lot`. A payload with no intent is the contact form's original shape and is read as
   a general enquiry; its topic and a leading "Private sale enquiry" line decide the stored intent.
   Private sale answers are stored in `private_sale_enquiry_detail`. A `lot` enquiry
   (docs/design/lot-enquiries.md) carries only the lot id: the API loads the lot itself and accepts
   it only when the lot page shows Enquire (ended, not sold, final result, public sale); then the
   enquiry is stored with intent `lot`, the department of the lot's sale, and a snapshot of the lot
   (number, title, artist, sale, estimate, first picture) in `marketing_enquiry_lot`, in the same
   transaction. Any other lot id, or an unknown one, is stored as a general enquiry with no error.
   The sender's receipt names the work ("your enquiry about Lot 12, Title"). The enquiry is routed on
   receipt: the specialist for its department in `enquiry_routing_rule`, else the fallback row,
   else nobody. It publishes `marketing_enquiry.received` (id, intent and department) and, when
   routed, `marketing_enquiry.assigned`; the message and contact details never enter an event.
3. A failed call shows the form's "We couldn't send your message" notice. The form never reports a
   success the API did not confirm.
4. The enquiry appears in the staff work inbox as "Contact enquiry" with a due time two business
   days after it arrived, matching the "We reply within two business days" copy. It is visible to
   client services and administrators. It opens at `/admin/enquiries/<id>`, which redirects to the
   record's reference address, `/admin/enquiries/E-1042`.
5. Staff work it from **Enquiries** in Bid admin (People): the list, then the record, where they
   assign it, change its status, add internal notes and close it with a reason. Client services
   reply from their own mail until replies are sent from the record. With replies by email on
   (docs/integrations/postmark-inbound.md), the client's emailed replies show on the record under
   "Replies by email", and email that could not be matched safely waits under Held email. Closing records
   `marketing_enquiry.status_changed` with the reason and the person who did it in the audit log.

## Working an enquiry

The Enquiries screens (`/admin/enquiries`) use `GET /admin/enquiries` (views: assigned to me, open, unassigned, private sales, closed,
all; filters on kind, department, status and assignee; cursor paging) and
`GET /admin/enquiries/<reference or id>`. `PATCH /admin/enquiries/<reference>` assigns, changes the
status (new, in progress, waiting on client, closed with a reason, converted by the convert flow
only), and adds an internal note. The request carries the `version` the person read; a change made
against an older version answers 409 with the current version. Assignments and status changes are
audited as `marketing_enquiry.assigned` and `.status_changed`.

Private sale enquiries are visible only to roles holding `enquiries.private_sale.read`
(administrator, sales manager, specialist, client services). The service hides them from everyone
else, including the person they are assigned to. Administrators and sales managers set the routing
table with `PUT /admin/enquiry-routing` from the **Routing** dialog on the list; each changed row is
audited as `enquiry_routing.changed`. `GET /admin/enquiry-assignees` names the staff an enquiry may
be given to, for the assignee and routing pickers.

The waiting time on the list counts from arrival against the two business day reply: a warning in
the last day, danger once it is overdue. It runs while an enquiry is new and stops once someone
is working it.

## Alert email

| Variable | Service | Meaning |
| --- | --- | --- |
| `BID_ENQUIRY_NOTIFICATION_EMAIL` | api | Staff inbox that receives one alert email per enquiry through the email outbox. Unset means no email; the work inbox still lists every enquiry. |

The alert is queued after the enquiry is stored. If it cannot be queued the enquiry is kept and an
error is logged with the enquiry id.

## Photos, documents and the acknowledgement

- A visitor's first file starts a draft (`POST /contact-enquiries/drafts`, limited like the form).
  The token is HMAC-signed with a key derived from `CHECK_IN_TOKEN_SECRET`, so no new secret is
  needed; rotating that secret ends open drafts. It is sent as `x-enquiry-draft` on `/uploads/*`.
- Files are held 24 hours (`upload_object.enquiry_draft_id`, or the signed-in owner), at most 8 per
  draft. The worker's hourly `gc-pending-uploads` job removes enquiry files that no enquiry holds.
- Sending claims the checked files into `marketing_enquiry_attachment`; rejected or unfinished files
  are left out and never stop the enquiry.
- Every enquiry queues `bid-enquiry-received` through the outbox, keyed `bid-enquiry-received:<id>`.
  It never carries the price in mind or the photos. The From address is the platform's no-reply, so
  the email tells the sender to write to the contact address and quote the reference.

## Rollback

`packages/db/drizzle/0277_rollback.sql` removes the reference, intent, owner and workflow columns,
the private sale detail, attachment, note, message and routing tables, and returns every closed
enquiry to `handled` and every other one to `new`. `packages/db/drizzle/0274_rollback.sql` drops
`marketing_enquiry`; stored enquiries are lost. Roll back the application release first, and roll
back `0277` before `0274`.

`packages/db/drizzle/0278_rollback.sql` deletes files uploaded for a draft (they have no user) and
restores `owner_user_id NOT NULL`; roll it back before `0277`.
