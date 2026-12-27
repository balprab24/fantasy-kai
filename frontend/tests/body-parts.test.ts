/** Which part of the body an injury report means (lib/bodyParts.ts). */
import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { bodyPart } from "../src/lib/bodyParts.ts";

const part = (injury: string | null) => bodyPart(injury)?.part ?? null;

describe("the part a report names", () => {
  it("is found for the words nflverse and Sleeper use", () => {
    const words = {
      Knee: "knee", "Knee - ACL + MCL": "knee", Kneecap: "knee", Ankle: "ankle", Achilles: "ankle", Hamstring: "thigh", Quadricep: "thigh",
      Quadriceps: "thigh", Thigh: "thigh", Groin: "groin", Hip: "hip", Glute: "hip", Calf: "shin", Shin: "shin", Fibula: "shin", "Lower Leg": "shin",
      Foot: "foot", Toe: "foot", Heel: "foot", Shoulder: "shoulder", "Shoulder - AC Joint": "shoulder", Collarbone: "shoulder",
      Pectoral: "chest", Chest: "chest", Rib: "ribs", Ribs: "ribs", Back: "back", Oblique: "belly", Abdomen: "belly",
      Biceps: "arm", Triceps: "arm", Arm: "arm", Forearm: "forearm", Elbow: "elbow", Wrist: "wrist", Hand: "hand", Thumb: "hand", Finger: "hand",
      Concussion: "head", Jaw: "head", Eye: "head", Migraine: "head", Neck: "neck", Illness: "whole", Cramps: "whole",
    };
    assert.deepEqual(Object.fromEntries(Object.keys(words).map((w) => [w, part(w)])), words);
  });

  it("is none for a rest day or for words that name no part", () => {
    for (const words of [null, "", "Undisclosed", "Rest", "Coach's Decision", "Suspension", "Upper Body", "Lower Body", "Not injury related - resting player"]) {
      assert.equal(bodyPart(words), null, String(words));
    }
  });

  it("has a side only when the report gives one", () => {
    const side = (injury: string) => bodyPart(injury)?.side;
    assert.deepEqual(["right Shoulder", "Left Hand", "Shoulder", "Left shoulder, right elbow"].map(side), ["right", "left", null, null]);
  });
});
