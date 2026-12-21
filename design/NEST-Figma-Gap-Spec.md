# NEST Web App — Figma vs Code Gap Spec

Source design: Figma "Nest Event App" → pages **Guest Web App** and **Organizer Web App**
(frames are 1920px wide desktop screens; PNG exports are in the two zip folders next to this file).

Code compared: `NestEvent-WebApp` (Next.js 16 App Router, Tailwind 4, zustand).
Existing structure: `app/(app)` = pages inside the sidebar shell, `app/(flow)` = full-page "← Back" screens,
wizard routes in `app/(flow)/organizer/events/new/*` with `_lib/use-draft.ts` (`WIZARD` map).

> Note: the comparison was done against the GitHub version (last push 25 Sep 2026). Before building,
> check each item below against the current local code and skip anything already done.

## How to use this file
1. Open the PNG with the same name as the frame (e.g. `View Event - Cancel RSVP.png`) for exact layout.
2. Follow existing components (`components/ui/*`, `FlowPage`, `DisplayTitle`, `Modal`, `Field`, `Toggle`, `Button`) and the dark theme tokens.
3. Do **not** copy the Figma mistakes listed at the end.

---

## Already in code (do not rebuild)
- Auth: role select, sign in, sign up, OTP verify, forgot/reset password; onboarding interests + profile.
- Guest: dashboard, search (Events/Organizers/Users/Tonight), filter, event details + map, cart, checkout (address, promo, card), success, My Tickets (Upcoming/Past), QR ticket, social feed, create post / verified post, comments, report, messages, profile, edit profile, friends (Followers/Following/Follow Requests), settings (password, terms, privacy, FAQ, support, delete account, **Become Organizer card**).
- Organizer: dashboard tabs, My Events (Live/Drafts/Past), Create Organization, Team & Roles, **Organization Submitted** success, create-event wizard (details, AI flyer, attendance, visibility incl. password, tickets, access restrictions, guest list + waitlist, review, boost), View Event, analytics, complimentary, scan, orders, refund requests, wallet (deposit, select card, bank accounts, transactions, withdraw modal).

---

## A. Guest — missing screens

### A1. RSVP flow (frames: `View Event - RSVP`, `View Event - Confirm RSVP`, `RSVP Confirmed`, `View Event - RSVP Confirmed`, `View Event - Cancel RSVP`)
Currently the RSVP button routes to checkout. Instead:
- **Confirm RSVP modal** (over event page): title "Confirm RSVP", short text about sharing email/phone with the organizer; fields **Email**, **Phone Number**; checkbox "I agree to receive marketing updates from the organizer"; buttons **Cancel** / **Confirm RSVP**.
- **RSVP Confirmed** full screen (same style as Checkout Successfully): NEST logo, "RSVP confirmed!", subtitle, two buttons (back home / view event).
- **Event page after RSVP**: shows "You're going" + outline button **Cancel RSVP** instead of price/RSVP.
- **Cancel RSVP modal**: "Cancel RSVP" / "Are you sure you want to cancel your RSVP?" → **No, Keep it** / **Yes, Cancel**.

### A2. Password-protected event (frame: `View Event - Password Protected`)
Modal shown before the event page is usable: title "Password Protected", text "Enter the event password to view this event and buy tickets.", field **Event Password**, buttons **Cancel** / **Unlock Event**. Wrong password → error state. Uses the password set in the organizer wizard (`visibility === "password"`).

### A3. Additional Information step (frame: `Additional Information`)
Checkout step between Cart and Checkout, driven by the organizer's Checkout Questions (C4).
- 4-step progress bar: **Tickets → Information → Payment → Confirmation** (also shown on Cart).
- Example fields: Full Name, Gender (Male / Female / Other radio), "Which genres do you like? (select all that apply)" checkboxes, Upload file (Choose File, PNG/JPG/PDF).
- Button **Continue to Payment**.

### A4. Write a Review (frame: `Write a review`)
Left: event card. Right: "How Was Your Experience?", 5-star picker, review textarea, **Submit Review**. Reached from a past ticket.

### A5. Rating & Reviews (frame: `Rating & Reviews`)
"Overall Rating" big number (4.7) + stars + "Based on ratings"; 6 small cards with star rows (Excellent, Good, Acceptable, Improvement needed, Significant Improvement — see mistakes list); list of review cards (avatar, name, stars, date, text).

### A6. Refund request flow (frames: `Request Refund`, `Review Request` ×2, `Request Status`)
1. **Request Refund**: event card (Midnight Garden…), "Why are you requesting a refund?" radio list — I can't attend the event anymore / Event date or time changed / Event was cancelled / Purchased by mistake / Other (please specify); Additional details textarea (0/250); **Continue**.
2. **Review Request**: Refund Request Details (Reason, Additional Details), info note that organizer will review; **Submit Refund Request**.
3. **Refund Request Sent**: green check, Request Details (Order ID, Ticket, Amount, Status = Under Review), note "We'll notify you once your refund request is approved or declined"; **Back to My Tickets**.
4. **Request Status**: same details card + status, reachable from the ticket.
Connect to the organizer's existing Refund Requests screen (statuses pending/refunded/declined).

### A7. Ticket valid / expired state (organizer page frames `My Ticket` ×2 under Ticket Validity)
Ticket QR page shows a **Valid** badge with "Valid from / Valid until"; expired version shows red **Expired** badge and red note "This ticket has expired and is no longer valid for entry." Depends on C7 validity rules.

### A8. Anonymous browse (frames under "Anonymous Browse")
Figma has Home / Search / Filter / Filter Result / View Event without login, but the frames still show a signed-in user ("Jon Snow", Log-Out). **Confirm with the designer** what the signed-out header shows before building. Code currently redirects to `/auth/role` when no user.

---

## B. Guest — partial

### B1. Cart
Add the 4-step progress bar (see A3) and **ticket sub-tiers**: a ticket group card (e.g. "VIP Experience") expands to checkbox rows (VIP Experience, VIP – Plus, VIP – Backstage with prices), Tickets Quantity stepper, **Add To Cart**; right side collapsed cards for other ticket types + Order Summary (Quantity, Tax fee, Ticket Price, Total Payment).

---

## C. Organizer — Create Event wizard missing steps

### C1. Ticket Groups (frames: `Create Ticket Group`, `Manage Group`)
- **Create Ticket Group**: Group Name, Description (optional, 0/200), Group Visibility **Visible / Hidden** (radio cards), info "Visible groups will be shown on the event page and checkout.", **Save Group** (orange).
- **Manage Group**: group header card (icon, name, "2 Tickets"); "Group Tickets — Add or remove tickets from this group" list with check circles + delete icons (VIP Experience $149, VIP – Plus $199, VIP – Backstage $299); **+ Add Ticket** (white); **Update Group** (orange).

### C2. Conditional Ticket Rules (frames: `Ticket Rules`, `Add Rule`)
The current "Ticket Access Restrictions" page (age, access area, notes) is a different feature — keep it, and add:
- **Ticket Rules**: title "Conditional Ticket Rules", subtitle "Set rules to make a ticket available based on another ticket's sales status."; **+ Add Rule**; "Active Rules (1)" cards with toggle (e.g. "Tier 2 Tickets — Available after Door Price sells out"); "Rule Summary" text; **Save & Continue**.
- **Add Rule**: Ticket Type To Be Controlled (select), Dependency On (select), Condition **Sells Out / Can't Buy Limit** (radio pills), "Rule Preview" box; **Save Rule**.

### C3. Custom Checkout Fees (frames: `Custom Checkout Fees`, `Add Custom Fee`)
- List: intro text, **+ Add Custom Fee**, fee rows with icon, name, sub-text, toggle and ⋮ menu (Facility Fee, Event Service Fee, Security Fee); **Save & Continue**.
- **Add Custom Fee**: Fee Name, Calculation Type **Fixed Amount / Percentage**, Amount, Apply To **Entire Event / Specific Ticket Types**; **Save Fee**.

### C4. Checkout Questions (frames: `Checkout Questions`, `Add Question`)
- List: intro, **+ Add Question**, question cards with type label, edit + delete icons and "Required" tag (Full Name, How Did You Hear About Us?, Select Your Interests, Upload ID / File); **Save & Continue**.
- **Add Question**: Question text; Question Type tiles **Text Input / Single Select / Multi Select / File Upload**; options list with remove icons + **+ Add Option** (for select types); **Required** toggle; **Save Question**.
These questions feed guest step A3.

### C5. Confirmation Message (frame: `Confirmation Message`)
Intro "Set a custom message to be shown to attendees after a successful ticket purchase or RSVP"; Message textarea (0/1000); **Preview** card ("Thank you for your purchase!" + message); **Save Message**.

### C6. Invite Guests (frames: `Event Visibility - Invite-Only`, `Invite Guests`)
- Visibility: when **Invite-Only** is on, its card expands with "4 guests invited" + **Edit** and note "Only invited guests can see and book this event".
- **Invite Guests**: search "Search by name, phone, email"; list rows (avatar, name) with **Invite** / **Invited** (orange) buttons; **Done**.

### C7. Edit Event layout (frame: `Edit Event`)
Code reuses the create wizard (works). Figma uses a single two-column page: left = Upload Event Photo + thumbnails + **Save & Continue**; right = Event Name, Organization, Short Tagline, Date/Time & Location fields. Optional to match.

---

## D. Organizer — other missing

### D1. Door Sales (frames: `Door Sales (In-Person)`, `Door Sales Dashboard`, `Sell Ticket`, `Ticket Issued`)
- **Door Sales (In-Person)**: card "Enable Door Sales — Sell tickets at the venue" with toggle; Settings rows → Select Tickets to Sell, Payment Methods (Cash, Card or Both), Ticket Issuance.
- **Door Sales Dashboard**: Sales Overview tiles **Online Sold / Door Sales / Total Sold** (248 / 37 / 285); **+ Sell Ticket**, **Ticket Scanner**, **View Door Sales**.
- **Sell Ticket**: left ticket group card with checkbox tiers + Tickets Quantity; right other ticket types, Payment Method **Cash / Card**; **Complete Sale**.
- **Ticket Issued**: green check "Ticket Sold Successfully", ticket card with QR, two buttons (share/print + sell another).
Entry point: View Event → "Door Sales (In-Person) — Sell tickets at the venue" row.

### D2. Ticket Validity (frames: `Ticket Validity`, `Add Validity Rule`)
- **Ticket Validity**: toggle "Enable Ticket Validity"; "Validity Rules" list (General Admission, VIP with date ranges); **+ Add Validity Rule**.
- **Add Validity Rule**: Ticket Type (select); Validity Type tiles **Date & Time / Date Only / Duration (After Purchase)**; Start (Valid From) and End (Expires At) date-time; info "The ticket will only be valid within the selected date and time range."; **Save Rule**.
Drives guest state A7 and should be checked by the scanner.

### D3. Team Invitation (frame: `Team Invitation`)
NEST logo, "Team Invitation", text "Alex Morgan invited you to join Night Bloom as a Door Manager", role card (Door Manager — Guestlist · Scanner); **Decline** / **Accept Invite**.

---

## E. Partial — complete to match Figma

### E1. Withdraw (frames: `Withdraw Amount`, `Withdraw Amount - Confirm`, `Withdrawal Requested`)
Code: one modal → toast. Figma (inside Settings → Wallet panel):
1. Amount field ("Please enter the amount you want to withdraw") + "Withdraw To" bank card (radio) → **Continue**.
2. **Confirm Withdrawal** modal: "$400.00 will be sent to this bank account." + bank card → **Cancel** / **Confirm**.
3. **Withdrawal Requested** modal: "$400 will be sent to your bank account. Please wait 24 to 48 hours for the admin to approve your request." → **Back to Wallet**.

### E2. Promo codes (frames: `Create Promo Code`, `Promo Code Detail`)
Code: inline Code + % Off panel in View Event. Figma:
- **Create Promo Code**: Code, Discount type (Percentage / Fixed), Discount value, Applies to (All tickets / Selected ticket types), Usage limit, Per-user limit, Starts, Expires → **Create promo**.
- **Promo Code Detail**: "NEST10 — 10% off · Active"; stat tiles Uses / Revenue / Discounts / Conversion; cards Eligible tickets (GA · VIP), Schedule (Aug 1–29), Usage (84 / 500); buttons **Edit promo**, **Pause promo**, **Back to promo codes**.

### E3. Tracking links (frames: `Tracking Link`, `Create Tracking Link`, `Link Performance`)
- **Tracking Link list**: event card + totals (clicks, sales, revenue, conversion), search, date filter, "All Tracking Links" cards per channel (Instagram Story, TikTok Campaign, Snapchat Promo, Blog Partner) each with stats; **Create Link**.
- **Create Tracking Link**: event card (changeable), Link Name ("Eg Instagram Story, TikTok Promo"), Source/Destination grid of 9 tiles (Instagram, TikTok, Snapchat, Share, Community, Email, Message, Link, Other), info note → **Create Tracking Link**.
- **Link Performance**: header (icon, name + edit, type, URL, **Copy Link**, ⋮), stats Clicks / Sales / Revenue / Conversion; range pills **7D / 30D / 90D / All Time**; "Clicks & Sales" line chart (months dropdown); Created / Last Activity; danger row **Delete Tracking Link** — "You can only delete this link if it has not generated any sales."

### E4. SMS Blast (frames: `SMS Blast` ×3, `SMS Blast Audience` ×2)
Code shows a "use the mobile app" toast. Figma:
- **SMS Blast**: stat tiles Sent / Delivered / Failed / Pending; tabs **Active / Completed / Rejected**; search; message cards (icon, sent date, title, preview); **Create SMS Blast**.
- **Audience**: Audience (Current attendees / Past attendees / Both), Event scope (this event / all organization events), Consent filter (Consented contacts only) → **Continue**.
- **Compose**: summary tiles Recipients (1,005 consented contacts) / Message / Delivery (SMS provider); Message textarea → **Send SMS**.

### E5. Boost Event (frames: `Boost Event` ×4)
Code shows a toast in Marketing Hub (boost exists only as a wizard step). Figma:
- List: stat tiles, three tabs, search, boosted event cards → **Create Boost Event**.
- Payment: Boost Duration, Daily Budget, Start (Immediately); Order Summary (duration, daily budget, tax, total); card selector → **Boost payment** / **Skip boost**.

---

## F. Figma mistakes — do not copy
- `Create Tracking Link`: all 9 source tiles are labelled "Instagram" (icons differ) → use real channel names.
- `Rating & Reviews`: "Acceptable" appears twice.
- `Boost Event` (one tab): bottom button says "Create SMS Blast" → should be "Create Boost Event".
- Frame names that don't match content: guest `Select Role` = Checkout Successfully screen; guest `Change Password` ×2 = Delete Account modals; organizer `Organization Successfully` = "Event Submitted"; organizer `Event Visibility` (one copy) = Attendance Model.
- Organizer page has duplicate flows (Create Event ×2, Create Organization ×2, event management under both Home and My Event) — treat them as one.
- Local components `Logout` modal and `Notifications` panel use a light/navy style; the app is dark — keep dark.
- Settings subtitle "Monitor Complaints and Search for User Issues" looks like admin placeholder copy.

## Suggested build order
1. Guest: A1 RSVP, A2 password unlock, A6 refund, A4/A5 reviews.
2. Wizard: C3 fees, C4 questions (+ A3 step), C5 confirmation, C6 invite guests, C1 groups, C2 rules.
3. Organizer ops: D1 door sales, D2 validity (+ A7), D3 team invitation.
4. Marketing: E2 promo, E3 tracking links, E4 SMS, E5 boost; E1 withdraw steps; B1 cart.
