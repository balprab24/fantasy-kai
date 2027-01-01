/**
 * The stadium photos, and who took each one. All of them are from Wikimedia Commons, under a licence that lets us
 * use them if we say whose they are, so a photo is never drawn without its line (`ui/StadiumPhoto.tsx`). The
 * licence, the author and the page of each were checked against Commons on 2026-12-27.
 *
 * By nflverse's id for the stadium, which is what the API sends with a game. All thirty on our map have one. A game
 * anywhere else gets a plain ground, never another stadium's picture.
 */
export interface StadiumPhoto {
  /** What the photo is of, by the name on the building today. */
  stadium: string;
  author: string;
  licence: string;
  /** Its page on Commons, which has the original and the licence's own text. */
  page: string;
}

const PHOTOS: Record<string, StadiumPhoto> = {
  ATL97: {
    stadium: "Mercedes-Benz Stadium",
    author: "Cqholt",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Mercedes-Benz_Stadium_20180602.jpg",
  },
  BAL00: {
    stadium: "M&T Bank Stadium",
    author: "Matthew Binebrink",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:M%26T_Bank_Stadium_Aerial_2022.jpg",
  },
  BOS00: {
    stadium: "Gillette Stadium",
    author: "Kenneth C. Zirkel",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Gillette_Stadium_entrance_and_lighthouse.jpg",
  },
  BUF00: {
    stadium: "Highmark Stadium",
    author: "Dekema",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:HighmarkDay.jpg",
  },
  CAR00: {
    stadium: "Bank of America Stadium",
    author: "Quintin Soloviev",
    licence: "CC BY 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Aerial_view_of_Bank_of_America_Stadium_in_Charlotte.jpg",
  },
  CHI98: {
    stadium: "Soldier Field",
    author: "Ken Lund",
    licence: "CC BY-SA 2.0",
    page: "https://commons.wikimedia.org/wiki/File:Soldier_Field,_Chicago,_Illinois_(14207354361).jpg",
  },
  CIN00: {
    stadium: "Paycor Stadium",
    author: "Antony-22",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Paycor_Stadium_2025.jpg",
  },
  CLE00: {
    stadium: "Huntington Bank Field",
    author: "Michael Barera",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Cleveland_August_2015_50_(FirstEnergy_Stadium).jpg",
  },
  DAL00: {
    stadium: "AT&T Stadium",
    author: "edwarddallas",
    licence: "public domain",
    page: "https://commons.wikimedia.org/wiki/File:AT%26T_Stadium_2022-08-24.jpg",
  },
  DEN00: {
    stadium: "Empower Field at Mile High",
    author: "Troutfarm27",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Empower_Field_at_Mile_High_exterior_2022.jpg",
  },
  DET00: {
    stadium: "Ford Field",
    author: "Mikerussell",
    licence: "CC BY-SA 3.0",
    page: "https://commons.wikimedia.org/wiki/File:Ford_Field_exterior.JPG",
  },
  GNB00: {
    stadium: "Lambeau Field",
    author: "Gonzo fan2007",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Lambeau_Field_from_Titletown.jpg",
  },
  HOU00: {
    stadium: "NRG Stadium",
    author: "U.S. Customs and Border Protection",
    licence: "public domain",
    page: "https://commons.wikimedia.org/wiki/File:NRG_Stadium,_Houston,_Texas,_United_States.jpg",
  },
  IND00: {
    stadium: "Lucas Oil Stadium",
    author: "Carol M. Highsmith",
    licence: "public domain",
    page: "https://commons.wikimedia.org/wiki/File:Aerial_view_of_Indianapolis,_Indiana,_with_a_focus_on_Lucas_Oil_Stadium,_highsm.40934.jpg",
  },
  JAX00: {
    stadium: "EverBank Stadium",
    author: "Quintin Soloviev",
    licence: "CC BY 4.0",
    page: "https://commons.wikimedia.org/wiki/File:EverBank_Stadium_aerial_view.jpg",
  },
  KAN00: {
    stadium: "Arrowhead Stadium",
    author: "Staff Sgt. Patrick Evenson, U.S. Air National Guard",
    licence: "public domain",
    page: "https://commons.wikimedia.org/wiki/File:Truman_Sports_Complex_Aerial.jpg",
  },
  LAX01: {
    stadium: "SoFi Stadium",
    author: "Doc Searls",
    licence: "CC BY 2.0",
    page: "https://commons.wikimedia.org/wiki/File:2022_04_19_ind-den-lax_149z_(52342564248).jpg",
  },
  MIA00: {
    stadium: "Hard Rock Stadium",
    author: "TheSoccerBoy",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Hard_Rock_Stadium_2017.jpg",
  },
  MIN01: {
    stadium: "U.S. Bank Stadium",
    author: "August Schwerdfeger",
    licence: "CC BY 4.0",
    page: "https://commons.wikimedia.org/wiki/File:U.S._Bank_Stadium_2021-09-23.jpg",
  },
  NAS00: {
    stadium: "Nissan Stadium",
    author: "Quintin Soloviev",
    licence: "CC BY 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Aerial_view_of_Nissan_Stadium_(Tennessee_Titans).jpg",
  },
  NOR00: {
    stadium: "Caesars Superdome",
    author: "Infrogmation of New Orleans",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:SUPERDOME_-_Poydras_Street,_New_Orleans,_10_August_2021_-_01.jpg",
  },
  NYC01: {
    stadium: "MetLife Stadium",
    author: "MiracleMiles",
    licence: "CC BY 4.0",
    page: "https://commons.wikimedia.org/wiki/File:MetLife_Stadium_Exterior,_2026_FIFA_World_Cup_(June_20,_2026).jpg",
  },
  PHI00: {
    stadium: "Lincoln Financial Field",
    author: "Dough4872",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Lincoln_Financial_Field_from_Pepsi_Plaza_at_night.jpeg",
  },
  PHO00: {
    stadium: "State Farm Stadium",
    author: "Troutfarm27",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:State_Farm_Stadium_2022.jpg",
  },
  PIT00: {
    stadium: "Acrisure Stadium",
    author: "Tony Webster",
    licence: "CC BY-SA 2.0",
    page: "https://commons.wikimedia.org/wiki/File:Pittsburgh_-_Acrisure_Stadium_and_Skyline_(53910936115).jpg",
  },
  SEA00: {
    stadium: "Lumen Field",
    author: "Ron Clausen",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:CenturyLink_Field_from_Space_Needle.jpg",
  },
  SFO01: {
    stadium: "Levi's Stadium",
    author: "Usbduong33",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Levi%27s_Stadium_from_Outside_the_Stadium.JPG",
  },
  TAM00: {
    stadium: "Raymond James Stadium",
    author: "Devin Morris",
    licence: "CC BY-SA 4.0",
    page: "https://commons.wikimedia.org/wiki/File:Raymond_James_Stadium_Aerial_(2).jpg",
  },
  VEG00: {
    stadium: "Allegiant Stadium",
    author: "Ken Lund",
    licence: "CC BY-SA 2.0",
    page: "https://commons.wikimedia.org/wiki/File:Allegiant_Stadium,_Las_Vegas,_Nevada_(51426794436).jpg",
  },
  WAS00: {
    stadium: "Northwest Stadium",
    author: "Charles from Port Chester, New York",
    licence: "CC BY 2.0",
    page: "https://commons.wikimedia.org/wiki/File:FedEx_Field,_Landover,_Maryland_(USA)_(53029669127).jpg",
  },
};

export function stadiumPhoto(stadium: string | null | undefined): StadiumPhoto | null {
  return stadium && Object.hasOwn(PHOTOS, stadium) ? PHOTOS[stadium] : null;
}

/** The licence's own text. Null for a photo in the public domain, which has none. */
export function deedOf(licence: string): string | null {
  const [, kind, version] = /^CC (BY(?:-SA)?) (\d\.0)$/.exec(licence) ?? [];
  return kind ? `https://creativecommons.org/licenses/${kind.toLowerCase()}/${version}/` : null;
}

/** Every one we have, for the test that holds each to its file and its credit. */
export const PHOTOGRAPHED = Object.keys(PHOTOS);
