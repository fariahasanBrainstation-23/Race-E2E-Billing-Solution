# Business rules: create a sub-reseller

- Application: MyOrbit BSS (UAT), https://uat-bss.race.net.bd
- Role: Super Admin
- Page: `/entity-management/sub-reseller`
- Parent reseller: `Brainstation Reseller 1`

## Confirmed rules

- **BR-01**: A Super Admin with valid credentials can log in.
- **BR-02**: A Super Admin can create a sub-reseller under the reseller `Brainstation Reseller 1`.
- **BR-03**: After saving, the new sub-reseller appears in the sub-reseller list.
- **BR-04**: The new sub-reseller has the status Active in the list.
- **BR-05**: Two sub-resellers cannot have the same name. Saving a duplicate name must be rejected.

## Observed, not yet confirmed

Seen on 2026-12-08, first on staging (https://bss-stg.orbitbd.net). Do not treat these as rules until they are confirmed.

The form at `/entity-management/sub-reseller/add` has five tabs: Basic & Billing Information,
Documents & Compliance, Financial & Wallet, Salesperson, and Communication & Metadata.
The final button is "Create Sub Reseller Entity".

- **OB-01**: These fields are required, and leaving one empty shows "<field> is required":
  Company, Business Division, Parent Entity, Sub Reseller Name, Division, District, Thana,
  Billing Type, Billing Cycle.
- **OB-02**: Entity Type (Sub Reseller), Status (Active, locked) and Ledger Type (Payment Ledger) are preset.
- **OB-03**: Contact Name, Mobile Number, Email and Address are optional.
- **OB-04**: The mobile number `123` shows "Enter a valid phone number with 11 digits".
- **OB-05**: The email `abc` shows "Email is not a valid email".
- **OB-06**: With the required fields on the first tab filled, the other tabs can be passed without input.
- **OB-07**: Billing Type offers Prepaid, Postpaid and Both. Billing Cycle offers 1 Month and 30 Days.

- **OB-08**: After saving, "Sub reseller entity added successfully" appears and the list opens.
- **OB-09**: A name already in use shows "Sub Reseller Name already exists" and blocks **Next**.
  The app's name check is sent with the company, so the same name may be allowed in another company.

Still unknown: whether the mobile number or email must be unique.

## Test data

- Generate data automatically. Tests may create sub-resellers freely.
- Start every name with `E2E` and add a unique suffix for each run.
- Use `example.com` email addresses.
- Do not edit or delete existing resellers or sub-resellers.
