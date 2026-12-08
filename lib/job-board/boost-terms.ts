// Client-safe terms of the Boost bundle: a featured listing plus a highlighted row and auto-bump, in one checkout.
// It costs the featured ladder price plus BOOST_EXTRAS_CENTS, less than the two add-ons bought on their own.
// The add-ons inside a Boost are recorded in board_job_upgrades without a payment intent of their own: the Boost's
// one payment is refunded as the featured payment, and its add-ons end with it (lib/job-board/boost.ts).
import { UPGRADES } from "./upgrade-terms";

/** What each add-on counts for inside a Boost (for revenue reports); they sum to BOOST_EXTRAS_CENTS. */
export const BOOST_INCLUDED = { highlight: 2000, bump: 3000 } as const;
export const BOOST_EXTRAS_CENTS = BOOST_INCLUDED.highlight + BOOST_INCLUDED.bump;
/** What the add-ons cost bought one by one, so the offer can show the saving. */
export const BOOST_EXTRAS_LIST_CENTS = UPGRADES.highlight.cents + UPGRADES.bump.cents;
export const BOOST_SAVING_CENTS = BOOST_EXTRAS_LIST_CENTS - BOOST_EXTRAS_CENTS;
export const boostPriceCents = (featuredCents: number) => featuredCents + BOOST_EXTRAS_CENTS;
