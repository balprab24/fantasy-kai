/**
 * Where on the body an injury is, for the drawing beside a hurt player. The reports write it in their own words
 * ("right Shoulder", "Knee - ACL", "Quadricep"): these cover every one that names a part of the body in nflverse's
 * reports from 2015 to 2026. Pure: tests/body-parts.test.ts.
 */
export type BodyPart =
  | "whole" | "head" | "neck" | "shoulder" | "chest" | "ribs" | "back" | "belly" | "arm" | "elbow" | "forearm" | "wrist"
  | "hand" | "hip" | "groin" | "thigh" | "knee" | "shin" | "ankle" | "foot";

/** The first that fits: "forearm" is before "arm" would match it, and an illness is nowhere in particular. */
const PARTS: readonly (readonly [BodyPart, RegExp])[] = [
  ["whole", /illness|virus|covid|\bflu\b|cramps|dehydrat|breath/],
  ["head", /concussion|head|face|facial|jaw|eye|nose|\bear\b|tooth|teeth|dental|mouth|chin\b|migraine|skull|orbital/],
  ["neck", /neck|throat|cervical|stinger/],
  ["chest", /chest|pectoral|\bpec|sternum|sternoclav|heart|lung/],
  ["shoulder", /shoulder|collarbone|clavicle|scapula|rotator/],
  ["ribs", /\brib/],
  ["back", /back|spine|lumbar|\bdisc\b/],
  ["belly", /abdom|core|oblique|stomach|\bside\b|kidney|spleen|hernia|appendi|liver|trunk/],
  ["forearm", /forearm|ulna|radius/],
  ["elbow", /elbow/],
  ["wrist", /wrist/],
  ["hand", /hand|finger|thumb|knuckle/],
  ["arm", /\barm\b|bicep|tricep|humerus/],
  ["hip", /\bhip|pelvi|glute|buttock|tailbone|coccyx/],
  ["groin", /groin|adductor|pubis/],
  ["thigh", /hamstring|quad|thigh|femur/],
  ["knee", /knee|patell|menisc|\bacl\b|\bmcl\b|\bpcl\b/],
  ["shin", /calf|shin|\bleg\b|fibula|tibia/],
  ["ankle", /ankle|achilles/],
  ["foot", /foot|feet|\btoe|heel|plantar|metatars/],
];

/** The part, and which side when the report says: it usually doesn't. Null for a rest day, or words that name no part. */
export function bodyPart(injury: string | null): { part: BodyPart; side: "left" | "right" | null } | null {
  const words = (injury ?? "").toLowerCase();
  if (/not injury related/.test(words)) return null;
  const part = PARTS.find(([, fits]) => fits.test(words))?.[0];
  if (!part) return null;
  const [left, right] = [/\bleft\b/.test(words), /\bright\b/.test(words)];
  return { part, side: left === right ? null : left ? "left" : "right" };
}
