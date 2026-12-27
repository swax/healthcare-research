// What a short visit has to cost, built up from pay, rent and supplies.
//
// The clinic is a shop with one person who sees patients and one assistant. Nearly all of its
// cost is fixed for the day, so the cost of a visit depends above all on how many people come
// in. Readers can run this clinic on the page, and one policy uses the result as the least that
// simple care can cost.
import type { Params } from './params.ts';

/** Who sees the patients. An assistant works with software and a nurse practitioner on call. */
export const CLINICIANS = ['doctor', 'nurse', 'assistant'] as const;
export type Clinician = (typeof CLINICIANS)[number];

/** Minutes of a quick visit. The day is divided into slots of this length. */
const SLOT = 15;

/** What the clinic spends in a day, $, whether or not anybody comes in. */
export interface ClinicDay {
  clinician: number;
  /** The assistant who receives and prepares patients. */
  helper: number;
  shop: number;
}

export function clinicDay(P: Params, who: Clinician): ClinicDay {
  const C = P.clinic;
  const { benefitLoad, physicianBenefitLoad } = P.finance.labor;
  /** Pay and benefits for the hours the clinic is open. */
  const day = (pay: number, load: number): number => (C.hoursOpen * pay * load) / C.hoursWorked;
  const doctor = day(C.payDoctor, physicianBenefitLoad);
  const nurse = day(C.payNurse, benefitLoad);
  const assistant = day(C.payAssistant, benefitLoad);
  return {
    clinician: { doctor, nurse, assistant: assistant + C.onCall * nurse }[who],
    // With software at the door, the assistant works alone.
    helper: who === 'assistant' ? 0 : assistant,
    shop: C.shop / C.daysOpen,
  };
}

/** Quick visits that fit in a day. */
export const slotsPerDay = (P: Params): number => (P.clinic.hoursOpen * 60) / SLOT;

export interface Visit {
  who: Clinician;
  /** Share of the day with a patient in the chair. */
  inUse: number;
  /** Whether an insurer has to be billed. */
  billed: boolean;
}

/** Cost of one visit by what the money is for, $. */
export interface VisitCost extends ClinicDay {
  supplies: number;
  billing: number;
}

/** Cost of a visit of some length. The default is a quick one. */
export function visitCost(
  P: Params,
  { who, inUse, billed }: Visit,
  minutes: number = SLOT,
): VisitCost {
  const { clinician, helper, shop } = clinicDay(P, who);
  const patients = (slotsPerDay(P) * inUse * SLOT) / minutes;
  return {
    clinician: clinician / patients,
    helper: helper / patients,
    shop: shop / patients,
    supplies: P.clinic.supplies,
    billing: billed ? P.clinic.billing : 0,
  };
}

export const totalOf = (cost: VisitCost): number =>
  cost.clinician + cost.helper + cost.shop + cost.supplies + cost.billing;

export type Job = keyof Params['clinic']['jobs'];

/** Cost of one kind of care from a nurse practitioner with part of the day in use, $. */
export function jobCost(P: Params, job: Job, inUse: number, billed = false): number {
  const { minutes, extra } = P.clinic.jobs[job];
  return totalOf(visitCost(P, { who: 'nurse', inUse, billed }, minutes)) + extra;
}

/** What each payer pays for a visit to the doctor that a quick visit could replace, $. */
export function visitPrices(P: Params): { medicaid: number; medicare: number; private: number } {
  const { esiPrice, ratio } = P.care.services.primaryVisit;
  const medicare = esiPrice / ratio;
  return {
    medicaid: medicare * P.markets.publicPrices.medicaidPhysician,
    medicare,
    private: esiPrice,
  };
}
