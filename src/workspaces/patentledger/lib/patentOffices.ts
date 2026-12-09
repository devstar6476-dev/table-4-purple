import type { JurisdictionFilter, PatentOfficeLink } from "../types/patent";

export interface PatentOfficeInfo {
  code: string;
  shortName: string;
  fullName: string;
  countryOrRegion: string;
  portalDomain: string;
}

export const PATENT_OFFICES: Record<string, PatentOfficeInfo> = {
  GB: {
    code: "GB",
    shortName: "UK IPO",
    fullName: "UK Intellectual Property Office (UK IPO)",
    countryOrRegion: "United Kingdom",
    portalDomain: "search-for-intellectual-property.service.gov.uk",
  },
  US: {
    code: "US",
    shortName: "USPTO",
    fullName: "United States Patent and Trademark Office (USPTO)",
    countryOrRegion: "United States",
    portalDomain: "ppubs.uspto.gov",
  },
  EP: {
    code: "EP",
    shortName: "EPO",
    fullName: "European Patent Office (EPO)",
    countryOrRegion: "European Patent Convention",
    portalDomain: "register.epo.org",
  },
  WO: {
    code: "WO",
    shortName: "WIPO",
    fullName: "World Intellectual Property Organization (WIPO PCT)",
    countryOrRegion: "International (PCT)",
    portalDomain: "patentscope.wipo.int",
  },
  JP: {
    code: "JP",
    shortName: "JPO",
    fullName: "Japan Patent Office (JPO)",
    countryOrRegion: "Japan",
    portalDomain: "j-platpat.inpit.go.jp",
  },
  DE: {
    code: "DE",
    shortName: "DPMA",
    fullName: "German Patent and Trade Mark Office (DPMA)",
    countryOrRegion: "Germany",
    portalDomain: "register.dpma.de",
  },
  FR: {
    code: "FR",
    shortName: "INPI",
    fullName: "Institut National de la Propriété Industrielle (INPI)",
    countryOrRegion: "France",
    portalDomain: "data.inpi.fr",
  },
  CN: {
    code: "CN",
    shortName: "CNIPA",
    fullName: "China National Intellectual Property Administration (CNIPA)",
    countryOrRegion: "China",
    portalDomain: "pss-system.cponline.cnipa.gov.cn",
  },
  KR: {
    code: "KR",
    shortName: "KIPO",
    fullName: "Korean Intellectual Property Office (KIPO)",
    countryOrRegion: "South Korea",
    portalDomain: "kipris.or.kr",
  },
  CA: {
    code: "CA",
    shortName: "CIPO",
    fullName: "Canadian Intellectual Property Office (CIPO)",
    countryOrRegion: "Canada",
    portalDomain: "ised-isde.canada.ca",
  },
  AU: {
    code: "AU",
    shortName: "IP Australia",
    fullName: "IP Australia (Australian Patent Office)",
    countryOrRegion: "Australia",
    portalDomain: "ipaustralia.gov.au",
  },
  CH: {
    code: "CH",
    shortName: "IGE / IPI",
    fullName: "Swiss Federal Institute of Intellectual Property",
    countryOrRegion: "Switzerland",
    portalDomain: "swissreg.ch",
  },
  NL: {
    code: "NL",
    shortName: "OCNL",
    fullName: "Netherlands Patent Office (Octrooicentrum Nederland)",
    countryOrRegion: "Netherlands",
    portalDomain: "mijnoctrooi.rvo.nl",
  },
  SE: {
    code: "SE",
    shortName: "PRV",
    fullName: "Swedish Intellectual Property Office (PRV)",
    countryOrRegion: "Sweden",
    portalDomain: "tc.prv.se",
  },
  IN: {
    code: "IN",
    shortName: "CGPDTM",
    fullName: "Indian Patent Office (CGPDTM)",
    countryOrRegion: "India",
    portalDomain: "iprsearch.ipindia.gov.in",
  },
};

export const JURISDICTION_FILTER_OPTIONS: Array<{
  id: JurisdictionFilter;
  label: string;
  officeName: string;
}> = [
  { id: "ALL", label: "All Offices", officeName: "Global & National Patent Offices" },
  { id: "GB", label: "UK IPO (GB)", officeName: "UK Intellectual Property Office" },
  { id: "US", label: "USPTO (US)", officeName: "US Patent & Trademark Office" },
  { id: "EP", label: "EPO (EP)", officeName: "European Patent Office" },
  { id: "WO", label: "WIPO (WO)", officeName: "WIPO PATENTSCOPE (PCT)" },
  { id: "DE", label: "DPMA (DE)", officeName: "German Patent Office" },
  { id: "JP", label: "JPO (JP)", officeName: "Japan Patent Office" },
  { id: "CN", label: "CNIPA (CN)", officeName: "China National IP Administration" },
  { id: "CA", label: "CIPO (CA)", officeName: "Canadian IP Office" },
  { id: "AU", label: "IP Australia (AU)", officeName: "IP Australia" },
];

export function parsePatentIdParts(rawId: string): {
  cleanId: string;
  countryCode: string;
  numberBody: string;
  kindCode: string;
  docdbNumber: string;
} {
  const cleanId = rawId.toUpperCase().replace(/[\s,.\-_/]+/g, "").trim();
  const match = cleanId.match(/^([A-Z]{2})(\d+[A-Z]?\d*?)([A-Z]\d?)?$/);
  if (!match) {
    const prefix = cleanId.slice(0, 2);
    const countryCode = /^[A-Z]{2}$/.test(prefix) ? prefix : "US";
    const rest = cleanId.slice(2);
    return {
      cleanId,
      countryCode,
      numberBody: rest,
      kindCode: "",
      docdbNumber: rest ? `${countryCode}-${rest}` : cleanId,
    };
  }

  // Better split for standard patent numbers like US7479949B2, GB2500000A, WO2020123456A1, EP3123456A1
  const stdMatch = cleanId.match(/^([A-Z]{2})(\d+)([A-Z]\d?)?$/);
  if (stdMatch) {
    const countryCode = stdMatch[1];
    const numberBody = stdMatch[2];
    const kindCode = stdMatch[3] || "";
    const docdbNumber = kindCode
      ? `${countryCode}-${numberBody}-${kindCode}`
      : `${countryCode}-${numberBody}`;
    return { cleanId, countryCode, numberBody, kindCode, docdbNumber };
  }

  const countryCode = match[1];
  const numberBody = match[2];
  const kindCode = match[3] || "";
  const docdbNumber = kindCode
    ? `${countryCode}-${numberBody}-${kindCode}`
    : `${countryCode}-${numberBody}`;
  return { cleanId, countryCode, numberBody, kindCode, docdbNumber };
}

export function getOfficeInfoForPatent(patentId: string): PatentOfficeInfo {
  const { countryCode } = parsePatentIdParts(patentId);
  if (PATENT_OFFICES[countryCode]) {
    return PATENT_OFFICES[countryCode];
  }
  return {
    code: countryCode,
    shortName: `${countryCode} Patent Office`,
    fullName: `National Patent Office (${countryCode})`,
    countryOrRegion: countryCode,
    portalDomain: "worldwide.espacenet.com",
  };
}

export function buildPatentOfficeLinks(
  patentId: string,
  applicationNumber?: string | null
): PatentOfficeLink[] {
  const { cleanId, countryCode, numberBody, kindCode } = parsePatentIdParts(patentId);
  const links: PatentOfficeLink[] = [];

  if (countryCode === "GB") {
    const gbBase = `GB${numberBody}`;
    links.push({
      label: "UK IPO Official Register (One IPO)",
      shortLabel: "UK IPO",
      officeCode: "GB",
      url: `https://www.search-for-intellectual-property.service.gov.uk/${encodeURIComponent(gbBase)}`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "US") {
    // Format US publication vs granted patent for direct USPTO PDF/viewer + Patent Center
    const formattedPdfNum =
      numberBody.length >= 10 && kindCode.startsWith("A")
        ? `${numberBody.slice(0, 4)}${numberBody.slice(4).padStart(7, "0")}`
        : numberBody;
    links.push({
      label: "USPTO Official Patent Document (PDF)",
      shortLabel: "USPTO PDF",
      officeCode: "US",
      url: `https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/${encodeURIComponent(formattedPdfNum)}`,
      isOfficialOffice: true,
    });
    links.push({
      label: "USPTO Patent Public Search",
      shortLabel: "USPTO",
      officeCode: "US",
      url: `https://ppubs.uspto.gov/pubwebapp/`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "EP") {
    links.push({
      label: "European Patent Register (EPO)",
      shortLabel: "EPO Register",
      officeCode: "EP",
      url: `https://register.epo.org/espacenet/application?number=EP${encodeURIComponent(numberBody)}`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "WO") {
    links.push({
      label: "WIPO PATENTSCOPE Official Record",
      shortLabel: "WIPO",
      officeCode: "WO",
      url: `https://patentscope.wipo.int/search/en/detail.jsf?docId=${encodeURIComponent(`WO${numberBody}`)}`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "CA" && /^\d+$/.test(numberBody)) {
    links.push({
      label: "Canadian Patents Database (CIPO)",
      shortLabel: "CIPO",
      officeCode: "CA",
      url: `https://www.ic.gc.ca/opic-cipo/cpd/eng/patent/${encodeURIComponent(numberBody)}/summary.html`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "DE") {
    links.push({
      label: "German Patent Register (DPMAregister)",
      shortLabel: "DPMA",
      officeCode: "DE",
      url: `https://register.dpma.de/DPMAregister/pat/einsteiger`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "AU") {
    const auNum = applicationNumber
      ? applicationNumber.replace(/[^0-9]/g, "")
      : numberBody;
    links.push({
      label: "IP Australia Patent Search",
      shortLabel: "IP Australia",
      officeCode: "AU",
      url: `https://ipsearch.ipaustralia.gov.au/patents/${encodeURIComponent(auNum)}`,
      isOfficialOffice: true,
    });
  } else if (countryCode === "JP") {
    links.push({
      label: "Japan Patent Office (J-PlatPat)",
      shortLabel: "JPO",
      officeCode: "JP",
      url: `https://www.j-platpat.inpit.go.jp/`,
      isOfficialOffice: true,
    });
  }

  // EPO Espacenet covers 100+ national patent offices worldwide (UK IPO, USPTO, EPO, WIPO, JPO, CNIPA, etc.)
  links.push({
    label: "EPO Espacenet Worldwide Register",
    shortLabel: "Espacenet",
    officeCode: "EPO",
    url: `https://worldwide.espacenet.com/patent/search?q=${encodeURIComponent(`pn=${cleanId}`)}`,
    isOfficialOffice: true,
  });

  links.push({
    label: "Google Patents Full Text & Citations",
    shortLabel: "Google Patents",
    officeCode: "GP",
    url: `https://patents.google.com/patent/${encodeURIComponent(cleanId)}/en`,
    isOfficialOffice: false,
  });

  return links;
}
