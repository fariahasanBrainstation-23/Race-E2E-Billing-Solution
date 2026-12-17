/**
 * Values for the Subreseller-purchase suite.
 *
 * Chain on UAT (a Reseller's only allowed parent is the company head office):
 *   Level 1 Brainstation Head Office (exists)
 *   Level 2 new Reseller
 *   Level 3 new Subreseller 1
 *   Level 4 new Subreseller 2  <- the customer and the commission setting belong here
 */
import { headOfficeLedgerRules } from './ledger-rules';
import { env } from '../config/environments';

export interface PartnerEntityData {
  company: string;
  businessDivision: string;
  entityType: string;
  namePrefix: string;
  mobileNumber: string;
  email: string;
  division: string;
  district: string;
  thana: string;
  address: string;
  billingType: string;
  billingCycle: string;
}

const common = {
  company: env.company, // per environment: tests/config/environments.ts
  mobileNumber: '01712345678',
  email: 'e2e.partner@example.com',
  division: 'Barisal',
  district: 'Barguna',
  thana: 'Amtali',
  address: 'House 1, Road 1, Amtali',
  billingType: 'Prepaid',
  billingCycle: '1 Month', // per-day price = price / days in the month the operation starts
};

/** Level 1: the company head office of this environment. */
export const headOffice = env.headOffice;

export const resellerData: PartnerEntityData = {
  ...common,
  businessDivision: 'Partner',
  entityType: 'Reseller',
  namePrefix: 'E2E Reseller',
};

export const subResellerData: PartnerEntityData = {
  ...common,
  businessDivision: 'Feeder',
  entityType: 'Sub Reseller',
  namePrefix: 'E2E Subreseller',
};

/** Create Partner Invoice Commission, set on Subreseller 2. */
export const commissionData = {
  category: 'Percentage',
  configurationType: 'All Plan and Service',
  /** Actual commission per level, top first: head office, reseller, subreseller 1, subreseller 2. */
  actual: [10, 20, 30, 40],
  /** Dummy commission per level (agreed: 0 everywhere). */
  dummy: [0, 0, 0, 0],
};

/** Customer under Subreseller 2: same values as the own-entity customer, other division. */
export const subResellerCustomer = {
  businessDivision: 'Feeder',
  entityType: 'Sub Reseller',
};

/**
 * Entity ledger rows each step adds, for EVERY level of the chain (head office, reseller,
 * subreseller 1, subreseller 2): the same row types as the head office of an own entity,
 * for that level's own share. Amount = customer amount x the level's Actual commission %.
 *
 * Purchase seen on UAT 2026-12-13 (SID2612012847, 100 BDT): every level got
 * "Activation Commission from Customer" CR 10 / 20 / 30 / 40, Commission 10% / 20% / 30% / 40%.
 * The other steps are assumed to follow the own-entity head office rows; to be confirmed by a run.
 */
export const entityLedgerRules = headOfficeLedgerRules;

/** Ledger read for every entity in the chain ("Invoice Ledger" on screen). */
export const entityLedgerType = 'ENTITY_INVOICE_LEDGER';
