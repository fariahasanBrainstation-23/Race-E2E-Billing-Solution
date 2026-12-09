# Test plan: create a sub-reseller

- **Seed:** `tests/seed.spec.ts`
- **Rules:** `docs/business-rules.md`
- **Tests:** `tests/sub-reseller.e2e.ts` (scenario 1) and `tests/create-sub-reseller.spec.ts` (scenarios 2 and 3)
- **Role:** Super Admin

## 1. Log in, create a sub-reseller, and check that a duplicate is not allowed (BR-01 to BR-05)

One continuous flow. Saves one record on UAT per run.

1. Log in on the login page.
2. Open the sub-reseller list and click **Create Sub Reseller**.
3. Fill the required fields, with parent `Brainstation Reseller 1` and a unique `E2E Subreseller` name.
4. Go through the other four tabs without input and click **Create Sub Reseller Entity**.
   **Expected:** "Sub reseller entity added successfully" appears and the list opens.
5. Search for the name.
   **Expected:** One row, with parent `Brainstation Reseller 1` and status Active.
6. Open the form again, fill it with the same name and click **Next**.
   **Expected:** "Sub Reseller Name already exists" appears and the form stays on the first tab.

## 2. Empty required fields (OB-01)

1. Open the form and click **Next**.

**Expected:** Each of the nine required fields shows "<field> is required" and the form stays on the first tab.

## 3. Invalid mobile number and email (OB-04, OB-05)

1. Enter the mobile number `123` and the email `abc`, then click **Next**.

**Expected:** "Enter a valid phone number with 11 digits" and "Email is not a valid email" appear.

## Not covered

- Duplicate mobile number or email: the rule is not known.
- Roles other than Super Admin.
- Input on the four optional tabs.
