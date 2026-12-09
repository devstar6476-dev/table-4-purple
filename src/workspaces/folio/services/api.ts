import type {
  ComparisonRow,
  DiagramAnalysis,
  GeocodeResult,
  NetworkIntelligence,
  ResearchDocument,
  SearchResultPayload,
  VolumeBlueprint,
} from '../types';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function getPatentImageProxyUrl(rawUrl: string): string {
  return `/api/folio/patents/image?url=${encodeURIComponent(rawUrl)}`;
}

export async function searchNaturalLanguage(
  query: string,
  sourceFilter: 'all' | 'patent' | 'journal' = 'all'
): Promise<SearchResultPayload> {
  return postJson<SearchResultPayload>('/api/folio/search/nl', { query, sourceFilter });
}

export async function fetchPatentFromGoogle(urlOrId: string) {
  return postJson<{ patent: SearchResultPayload['patents'][number] }>('/api/folio/patents/fetch', {
    urlOrId,
  });
}

export async function fetchPortfolioCitations(canonicalIds: string[]) {
  return postJson<{
    citationsByPatent: Record<string, import('../types').PatentCitationBundle>;
  }>('/api/folio/patents/citations', { canonicalIds });
}

export async function analyzeDocumentWithAI(document: Partial<ResearchDocument>) {
  return postJson<{
    analysis: {
      labels: string[];
      metadataLabels: string[];
      domainCategory: string;
      maturityStage: string;
      summaryProblem: string;
      summaryMechanism: string;
      summaryClaims: string;
      summaryLimitations: string;
      trlLevel: number;
      trlLabel: string;
      trlConfidence: number;
      trlRationale: string;
    };
  }>('/api/folio/documents/analyze', { document });
}

export async function ingestPdfDocument(filename: string, base64Data: string) {
  return postJson<{
    document: Omit<ResearchDocument, 'id' | 'portfolioId' | 'ownerId' | 'notes' | 'createdAt' | 'updatedAt'>;
  }>('/api/folio/documents/ingest-pdf', { filename, base64Data });
}

export async function analyzePatentDiagram(payload: {
  figureUrl?: string;
  imageBase64?: string;
  mimeType?: string;
  title: string;
  claims: string[];
  abstract: string;
  figureIndex: number;
}) {
  return postJson<{ diagramAnalysis: DiagramAnalysis }>('/api/folio/documents/analyze-diagram', payload);
}

export async function reconstruct3DVolume(payload: {
  figureUrl?: string;
  imageBase64?: string;
  mimeType?: string;
  title: string;
  claims: string[];
  abstract: string;
  callouts?: DiagramAnalysis['callouts'];
}) {
  return postJson<{ volumeBlueprint: VolumeBlueprint }>('/api/folio/documents/reconstruct-3d', payload);
}

export async function analyzePortfolioNetwork(documents: ResearchDocument[]) {
  return postJson<{ intelligence: NetworkIntelligence }>('/api/folio/portfolio/analyze-network', {
    documents,
  });
}

export async function fetchInventorPatentHistory(payload: {
  inventorName: string;
  organizations?: string[];
  knownPatentIds?: string[];
}): Promise<import('../types').InventorPatentHistoryPayload> {
  return postJson<import('../types').InventorPatentHistoryPayload>(
    '/api/folio/inventors/patent-history',
    payload
  );
}

export async function fetchInventorScholarCrossRef(payload: {
  personName: string;
  organizations?: string[];
  keywords?: string;
  patents: Array<{
    canonicalId: string;
    title: string;
    abstract?: string;
    filingDate?: string;
    publicationDate?: string;
    creators?: string[];
    organizations?: string[];
    labels?: string[];
  }>;
}): Promise<import('../types').ScholarCrossRefPayload> {
  return postJson<import('../types').ScholarCrossRefPayload>(
    '/api/folio/inventors/scholar-crossref',
    payload
  );
}

export async function searchOrganizationPortfolio(payload: {
  organizationName: string;
  mode?: import('../types').OrganizationSearchMode;
  keywords?: string;
  cpcCode?: string;
  jurisdiction?: string;
  statusFilter?: 'all' | 'granted' | 'application';
  yearFrom?: number;
  yearTo?: number;
  knownPatentIds?: string[];
}): Promise<import('../types').OrganizationSearchPayload> {
  return postJson<import('../types').OrganizationSearchPayload>(
    '/api/folio/organizations/search',
    payload
  );
}

export async function compareDocuments(
  targetDoc: ResearchDocument,
  referenceDocs: ResearchDocument[]
) {
  return postJson<{
    comparison: {
      synthesis: string;
      rows: ComparisonRow[];
    };
  }>('/api/folio/portfolio/compare', { targetDoc, referenceDocs });
}

export async function askPortfolioAnalyst(question: string, documents: ResearchDocument[]) {
  return postJson<{ answer: string }>('/api/folio/portfolio/ask', { question, documents });
}

export async function extractPatentPostalAddress(payload: {
  canonicalId: string;
  sourceUrl?: string;
  title?: string;
}) {
  return postJson<{
    canonicalId: string;
    pdfUrl: string;
    found: boolean;
    primaryPostalAddress: string;
    postalAddressSource: string;
    listedLocations: Array<{ role: string; entity: string; address: string }>;
  }>('/api/folio/patents/extract-address', payload);
}

export async function geocodeAddress(address: string, regionCode?: string) {
  return postJson<{ result: GeocodeResult; cached?: boolean }>('/api/folio/maps/geocode', {
    address,
    regionCode,
  });
}
