import { ApiError } from "@/lib/api";
import { EspnFileError } from "@/lib/espn";
import { ExtensionError } from "@/lib/espnExtension";

/** The API's own words when it sent some; it writes `detail` for a person. */
export function leagueError(error: unknown, platform: string): string {
  if (error instanceof ApiError || error instanceof EspnFileError || error instanceof ExtensionError) return error.message;
  return platform === "sleeper"
    ? "Sleeper could not be reached. Try again in a moment."
    : "That didn’t go through. Check your connection and try again.";
}
