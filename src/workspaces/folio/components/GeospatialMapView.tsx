/// <reference types="google.maps" />
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Check,
  Compass,
  Crosshair,
  ExternalLink,
  Layers,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { extractPatentPostalAddress, geocodeAddress } from '../services/api';
import type { GeocodeResult, ResearchDocument } from '../types';
import { getConfidenceBand, resolveDocumentTrl } from '../utils/trlGrading';

type TrlBandFilter = 'all' | '1-3' | '4-6' | '7-9';

interface GeospatialMapViewProps {
  documents: ResearchDocument[];
  selectedDoc: ResearchDocument | null;
  onSelectDocId: (docId: string) => void;
  onOpenReader: (docId: string) => void;
  onUpdateDocumentAddress: (
    docId: string,
    payload: {
      postalAddress: string;
      postalAddressSource: string;
      listedLocations?: Array<{ role: string; entity: string; address: string }>;
    }
  ) => Promise<void>;
}

type MapLayerMode = 'roadmap' | 'hybrid' | 'terrain';

interface PlottedSite {
  key: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  granularity: string;
  placeId: string;
  primaryDoc: ResearchDocument;
  docs: ResearchDocument[];
}

interface SecondaryInventorNode {
  key: string;
  address: string;
  lat: number;
  lng: number;
  entities: Array<{ entity: string; role: string; patentId: string }>;
  parentCoords: Array<{ lat: number; lng: number }>;
}

interface SiteMarkerWithWindowProps {
  site: PlottedSite;
  isSelected: boolean;
  onSelectSite: (site: PlottedSite) => void;
  infoWindowOpen: boolean;
  onCloseWindow: () => void;
  onOpenReader: (docId: string) => void;
  onSelectDocId: (docId: string) => void;
}

function SiteMarkerWithWindow({
  site,
  isSelected,
  onSelectSite,
  infoWindowOpen,
  onCloseWindow,
  onOpenReader,
  onSelectDocId,
}: SiteMarkerWithWindowProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const avgTrl = Math.round(
    site.docs.reduce((acc, doc) => acc + resolveDocumentTrl(doc).level, 0) / site.docs.length
  );
  const representativeTrl = resolveDocumentTrl({ ...site.primaryDoc, trlLevel: avgTrl });

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: site.lat, lng: site.lng }}
        zIndex={isSelected ? 1000 : 100 + site.docs.length}
        title={`${site.formattedAddress} (${site.docs.length} ${site.docs.length === 1 ? 'patent' : 'patents'})`}
        onClick={() => onSelectSite(site)}
      >
        <div className="flex flex-col items-center cursor-pointer select-none">
          <div
            className={`px-2 py-1 rounded shadow-md border text-[11px] font-semibold leading-tight flex items-center gap-1.5 transition-transform ${
              isSelected
                ? 'scale-105 bg-slate-900 text-white border-slate-950'
                : 'bg-white text-slate-900 border-slate-300 hover:border-blue-500'
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-sm shrink-0"
              style={{ backgroundColor: representativeTrl.spec.hex }}
            />
            <span className="font-mono tabular-nums">
              {site.docs.length > 1
                ? `${site.docs.length} Patents · ${site.formattedAddress.split(',')[0]}`
                : site.primaryDoc.canonicalId}
            </span>
          </div>
          <div
            className="w-2.5 h-2.5 rotate-45 -mt-1.5 border-r border-b"
            style={{
              backgroundColor: isSelected ? '#0f172a' : '#ffffff',
              borderColor: isSelected ? '#020617' : '#cbd5e1',
            }}
          />
        </div>
      </AdvancedMarker>

      {infoWindowOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseWindow} maxWidth={340}>
          <div className="p-1 space-y-2.5 text-slate-900 max-w-[310px]">
            <div className="border-b border-slate-200 pb-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                Patent Postal Location
              </div>
              <div className="text-sm font-semibold text-slate-900 mt-0.5">
                {site.formattedAddress}
              </div>
              <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                {site.lat.toFixed(4)}, {site.lng.toFixed(4)} · {site.granularity}
              </div>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {site.docs.map((doc) => {
                const trl = resolveDocumentTrl(doc);
                return (
                  <div
                    key={doc.id}
                    className="p-2 rounded border border-slate-200 bg-slate-50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono tabular-nums font-semibold text-blue-700">
                        {doc.canonicalId}
                      </span>
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold text-white tabular-nums"
                        style={{ backgroundColor: trl.spec.hex }}
                      >
                        TRL {trl.level} · {trl.confidence}%
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-900 leading-snug">
                      {doc.title}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {doc.organizations[0] || doc.creators[0] || 'Patent Record'}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Source: {doc.postalAddressSource || 'Patent Record'}
                    </div>
                    <div className="flex items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectDocId(doc.id);
                          onOpenReader(doc.id);
                        }}
                        className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        Open Reader &amp; 3D
                      </button>
                      {doc.sourceUrl && (
                        <a
                          href={doc.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900"
                        >
                          <span>Patent</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface SecondaryMarkerWithWindowProps {
  node: SecondaryInventorNode;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}

function SecondaryMarkerWithWindow({
  node,
  isOpen,
  onOpen,
  onClose,
}: SecondaryMarkerWithWindowProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: node.lat, lng: node.lng }}
        zIndex={40}
        title={`Inventor Location: ${node.address}`}
        onClick={onOpen}
      >
        <Pin background="#0284c7" borderColor="#0369a1" glyphColor="#ffffff" scale={0.78} />
      </AdvancedMarker>
      {isOpen && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 space-y-1.5 text-slate-900">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-700">
              Inventor / Listed Patent Hub
            </div>
            <div className="text-xs font-semibold text-slate-900">{node.address}</div>
            <div className="space-y-1 max-h-36 overflow-y-auto">
              {node.entities.map((ent, idx) => (
                <div key={`${ent.patentId}-${idx}`} className="text-[11px] text-slate-700">
                  <span className="font-medium">{ent.entity}</span>{' '}
                  <span className="text-slate-500">({ent.role})</span>{' '}
                  <span className="font-mono text-[10px] text-blue-700">{ent.patentId}</span>
                </div>
              ))}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface MapLayersAndCameraProps {
  sites: PlottedSite[];
  secondaryNodes: SecondaryInventorNode[];
  showInventorLinks: boolean;
  showHubRings: boolean;
  focusRequest: { lat: number; lng: number; zoom: number; nonce: number } | null;
  fitNonce: number;
}

function MapLayersAndCamera({
  sites,
  secondaryNodes,
  showInventorLinks,
  showHubRings,
  focusRequest,
  fitNonce,
}: MapLayersAndCameraProps) {
  const map = useMap();
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const circlesRef = useRef<google.maps.Circle[]>([]);
  const hasAutoFittedRef = useRef(false);

  const fitAll = useCallback(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    const points: Array<{ lat: number; lng: number }> = [
      ...sites.map((s) => ({ lat: s.lat, lng: s.lng })),
      ...(showInventorLinks ? secondaryNodes.map((n) => ({ lat: n.lat, lng: n.lng })) : []),
    ];
    if (points.length === 0) return;
    if (points.length === 1) {
      map.panTo(points[0]);
      map.setZoom(11);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    points.forEach((pt) => bounds.extend(pt));
    map.fitBounds(bounds, 64);
  }, [map, sites, secondaryNodes, showInventorLinks]);

  useEffect(() => {
    if (!map || sites.length === 0 || hasAutoFittedRef.current) return;
    hasAutoFittedRef.current = true;
    fitAll();
  }, [map, sites.length, fitAll]);

  useEffect(() => {
    if (fitNonce > 0) {
      fitAll();
    }
  }, [fitNonce, fitAll]);

  useEffect(() => {
    if (!map || !focusRequest) return;
    map.panTo({ lat: focusRequest.lat, lng: focusRequest.lng });
    map.setZoom(focusRequest.zoom);
  }, [map, focusRequest]);

  // Imperative Polyline & Circle layers stored in refs (cleaned up strictly on change/unmount)
  useEffect(() => {
    polylinesRef.current.forEach((pl) => pl.setMap(null));
    polylinesRef.current = [];
    circlesRef.current.forEach((c) => c.setMap(null));
    circlesRef.current = [];

    if (!map || typeof google === 'undefined' || !google.maps) return;

    if (showHubRings) {
      sites.forEach((site) => {
        const trl = resolveDocumentTrl(site.primaryDoc);
        const circle = new google.maps.Circle({
          map,
          center: { lat: site.lat, lng: site.lng },
          radius: 18000 + site.docs.length * 12000,
          fillColor: trl.spec.hex,
          fillOpacity: 0.12,
          strokeColor: trl.spec.hex,
          strokeOpacity: 0.5,
          strokeWeight: 1.5,
          clickable: false,
        });
        circlesRef.current.push(circle);
      });
    }

    if (showInventorLinks) {
      secondaryNodes.forEach((node) => {
        node.parentCoords.forEach((parent) => {
          if (Math.abs(parent.lat - node.lat) < 0.01 && Math.abs(parent.lng - node.lng) < 0.01) {
            return;
          }
          const line = new google.maps.Polyline({
            map,
            path: [
              { lat: node.lat, lng: node.lng },
              { lat: parent.lat, lng: parent.lng },
            ],
            geodesic: true,
            strokeColor: '#0284c7',
            strokeOpacity: 0.65,
            strokeWeight: 1.75,
            clickable: false,
          });
          polylinesRef.current.push(line);
        });
      });
    }

    return () => {
      polylinesRef.current.forEach((pl) => pl.setMap(null));
      polylinesRef.current = [];
      circlesRef.current.forEach((c) => c.setMap(null));
      circlesRef.current = [];
    };
  }, [map, sites, secondaryNodes, showInventorLinks, showHubRings]);

  return null;
}

export function GeospatialMapView({
  documents,
  selectedDoc,
  onSelectDocId,
  onOpenReader,
  onUpdateDocumentAddress,
}: GeospatialMapViewProps) {
  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  const [mapLayer, setMapLayer] = useState<MapLayerMode>('roadmap');
  const [trlFilter, setTrlFilter] = useState<TrlBandFilter>('all');
  const [showInventorLinks, setShowInventorLinks] = useState(true);
  const [showHubRings, setShowHubRings] = useState(true);

  const [geocodeByAddress, setGeocodeByAddress] = useState<Record<string, GeocodeResult>>({});
  const [geocodeErrors, setGeocodeErrors] = useState<Record<string, string>>({});
  const [isGeocoding, setIsGeocoding] = useState(false);

  const [extractingDocId, setExtractingDocId] = useState<string | null>(null);
  const [isBatchExtracting, setIsBatchExtracting] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [addressDraft, setAddressDraft] = useState('');

  const [activeSiteKey, setActiveSiteKey] = useState<string | null>(null);
  const [activeSecondaryKey, setActiveSecondaryKey] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    nonce: number;
  } | null>(null);
  const [fitNonce, setFitNonce] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);

  const inFlightAddressesRef = useRef<Record<string, boolean>>({});

  const patentDocs = useMemo(() => {
    return documents.filter((doc) => {
      const trl = resolveDocumentTrl(doc);
      if (trlFilter === '1-3') return trl.level <= 3;
      if (trlFilter === '4-6') return trl.level >= 4 && trl.level <= 6;
      if (trlFilter === '7-9') return trl.level >= 7;
      return true;
    });
  }, [documents, trlFilter]);

  const allNeededAddresses = useMemo(() => {
    const dict: Record<string, string> = {};
    patentDocs.forEach((doc) => {
      if (doc.postalAddress?.trim()) {
        const clean = doc.postalAddress.trim();
        dict[clean.toLowerCase()] = clean;
      }
      if (showInventorLinks && Array.isArray(doc.listedLocations)) {
        doc.listedLocations.forEach((loc) => {
          if (loc.address?.trim()) {
            const clean = loc.address.trim();
            dict[clean.toLowerCase()] = clean;
          }
        });
      }
    });
    return Object.values(dict);
  }, [patentDocs, showInventorLinks]);

  const pendingAddressesKey = useMemo(() => {
    return allNeededAddresses
      .filter((addr) => {
        const k = addr.toLowerCase();
        return !geocodeByAddress[k] && !geocodeErrors[k] && !inFlightAddressesRef.current[k];
      })
      .sort()
      .join('||');
  }, [allNeededAddresses, geocodeByAddress, geocodeErrors]);

  // Geocode uncached patent postal addresses via server-side Geocoding API v4 proxy
  useEffect(() => {
    if (!pendingAddressesKey || !mapsApiKey) return;
    let cancelled = false;
    const queue = pendingAddressesKey.split('||').filter(Boolean);
    if (queue.length === 0) return;

    queue.forEach((addr) => {
      inFlightAddressesRef.current[addr.toLowerCase()] = true;
    });
    setIsGeocoding(true);

    (async () => {
      for (const addr of queue) {
        if (cancelled) break;
        const k = addr.toLowerCase();
        try {
          const res = await geocodeAddress(addr);
          if (!cancelled) {
            setGeocodeByAddress((prev) => ({ ...prev, [k]: res.result }));
          }
        } catch (err) {
          if (!cancelled) {
            setGeocodeErrors((prev) => ({
              ...prev,
              [k]: err instanceof Error ? err.message : 'Unable to geocode address.',
            }));
          }
        } finally {
          delete inFlightAddressesRef.current[k];
        }
      }
      if (!cancelled) {
        setIsGeocoding(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingAddressesKey, mapsApiKey]);

  const handleRetryGeocoding = () => {
    setGeocodeErrors({});
    setActionError(null);
  };

  const handleExtractAddress = async (doc: ResearchDocument) => {
    setExtractingDocId(doc.id);
    setActionError(null);
    try {
      const res = await extractPatentPostalAddress({
        canonicalId: doc.canonicalId,
        sourceUrl: doc.sourceUrl,
        title: doc.title,
      });
      if (!res.found || !res.primaryPostalAddress) {
        setActionError(`No postal address was found printed on ${doc.canonicalId}. You can enter one manually.`);
        return;
      }
      await onUpdateDocumentAddress(doc.id, {
        postalAddress: res.primaryPostalAddress,
        postalAddressSource: res.postalAddressSource,
        listedLocations: res.listedLocations,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to extract patent postal address.');
    } finally {
      setExtractingDocId(null);
    }
  };

  const handleExtractMissingAll = async () => {
    const missing = documents.filter((d) => d.sourceType === 'patent' && !d.postalAddress?.trim());
    if (missing.length === 0) return;
    setIsBatchExtracting(true);
    setActionError(null);
    try {
      for (const doc of missing) {
        const res = await extractPatentPostalAddress({
          canonicalId: doc.canonicalId,
          sourceUrl: doc.sourceUrl,
          title: doc.title,
        });
        if (res.found && res.primaryPostalAddress) {
          await onUpdateDocumentAddress(doc.id, {
            postalAddress: res.primaryPostalAddress,
            postalAddressSource: res.postalAddressSource,
            listedLocations: res.listedLocations,
          });
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Batch address extraction interrupted.');
    } finally {
      setIsBatchExtracting(false);
    }
  };

  const handleSaveManualAddress = async (doc: ResearchDocument) => {
    const cleaned = addressDraft.trim();
    if (!cleaned) return;
    setActionError(null);
    await onUpdateDocumentAddress(doc.id, {
      postalAddress: cleaned,
      postalAddressSource: 'Researcher Verified Postal Address',
      listedLocations: doc.listedLocations,
    });
    setEditingDocId(null);
    setAddressDraft('');
    // Clear previous error if re-entering this address
    setGeocodeErrors((prev) => {
      const next = { ...prev };
      delete next[cleaned.toLowerCase()];
      return next;
    });
  };

  // Group patents sharing the same geocoded Place ID / coordinates into clean interactive site pins
  const plottedSites = useMemo<PlottedSite[]>(() => {
    const siteDict: Record<string, PlottedSite> = {};
    patentDocs.forEach((doc) => {
      const rawAddr = doc.postalAddress?.trim();
      if (!rawAddr) return;
      const geo = geocodeByAddress[rawAddr.toLowerCase()];
      if (!geo) return;
      const key = geo.placeId || `${geo.lat.toFixed(4)}:${geo.lng.toFixed(4)}`;
      if (!siteDict[key]) {
        siteDict[key] = {
          key,
          formattedAddress: geo.formattedAddress,
          lat: geo.lat,
          lng: geo.lng,
          granularity: geo.granularity,
          placeId: geo.placeId,
          primaryDoc: doc,
          docs: [doc],
        };
      } else {
        siteDict[key].docs.push(doc);
      }
    });
    return Object.values(siteDict);
  }, [patentDocs, geocodeByAddress]);

  const secondaryNodes = useMemo<SecondaryInventorNode[]>(() => {
    if (!showInventorLinks) return [];
    const nodeDict: Record<string, SecondaryInventorNode> = {};
    patentDocs.forEach((doc) => {
      const parentGeo = doc.postalAddress?.trim()
        ? geocodeByAddress[doc.postalAddress.trim().toLowerCase()]
        : undefined;
      if (!Array.isArray(doc.listedLocations)) return;
      doc.listedLocations.forEach((loc) => {
        const cleanAddr = loc.address?.trim();
        if (!cleanAddr) return;
        const geo = geocodeByAddress[cleanAddr.toLowerCase()];
        if (!geo) return;
        // Skip plotting secondary pin directly on top of primary assignee HQ unless different role
        if (
          parentGeo &&
          Math.abs(parentGeo.lat - geo.lat) < 0.008 &&
          Math.abs(parentGeo.lng - geo.lng) < 0.008
        ) {
          return;
        }
        const key = geo.placeId || `${geo.lat.toFixed(4)}:${geo.lng.toFixed(4)}`;
        if (!nodeDict[key]) {
          nodeDict[key] = {
            key,
            address: geo.formattedAddress,
            lat: geo.lat,
            lng: geo.lng,
            entities: [{ entity: loc.entity, role: loc.role, patentId: doc.canonicalId }],
            parentCoords: parentGeo ? [{ lat: parentGeo.lat, lng: parentGeo.lng }] : [],
          };
        } else {
          nodeDict[key].entities.push({
            entity: loc.entity,
            role: loc.role,
            patentId: doc.canonicalId,
          });
          if (parentGeo) {
            nodeDict[key].parentCoords.push({ lat: parentGeo.lat, lng: parentGeo.lng });
          }
        }
      });
    });
    return Object.values(nodeDict);
  }, [patentDocs, geocodeByAddress, showInventorLinks]);

  const missingPatentAddressesCount = useMemo(
    () => documents.filter((d) => d.sourceType === 'patent' && !d.postalAddress?.trim()).length,
    [documents]
  );

  const uniqueGeocodeErrorList = useMemo(() => {
    return Object.entries(geocodeErrors).map(([addr, msg]) => ({ addr, msg }));
  }, [geocodeErrors]);

  const handleFocusDoc = (doc: ResearchDocument) => {
    onSelectDocId(doc.id);
    const addr = doc.postalAddress?.trim();
    if (!addr) return;
    const geo = geocodeByAddress[addr.toLowerCase()];
    if (!geo) return;
    const key = geo.placeId || `${geo.lat.toFixed(4)}:${geo.lng.toFixed(4)}`;
    setActiveSecondaryKey(null);
    setActiveSiteKey(key);
    setFocusRequest({ lat: geo.lat, lng: geo.lng, zoom: 10, nonce: Date.now() });
  };

  return (
    <section className="space-y-4">
      {/* Geospatial Header & Map Layer Controls */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-blue-700" />
              <h2 className="text-base font-semibold text-slate-900">
                Patent Geospatial Map &amp; Postal Footprint
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Extracts assignee, applicant, and inventor postal addresses listed on each patent and plots them onto interactive Google Maps layers color-coded by NASA TRL readiness.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {missingPatentAddressesCount > 0 && (
              <button
                type="button"
                onClick={handleExtractMissingAll}
                disabled={isBatchExtracting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-md cursor-pointer"
              >
                {isBatchExtracting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {isBatchExtracting
                    ? 'Extracting Patent Addresses…'
                    : `Extract ${missingPatentAddressesCount} Missing Address${missingPatentAddressesCount === 1 ? '' : 'es'}`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setFitNonce((n) => n + 1)}
              disabled={plottedSites.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 rounded-md cursor-pointer"
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Fit All Patents</span>
            </button>
          </div>
        </div>

        {/* Layer Controls + TRL Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 mr-1">
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              Map Layer:
            </span>
            {(
              [
                { id: 'roadmap', label: 'Street & Jurisdiction' },
                { id: 'hybrid', label: 'Satellite & Facilities' },
                { id: 'terrain', label: 'Topographic' },
              ] as Array<{ id: MapLayerMode; label: string }>
            ).map((layer) => (
              <button
                key={layer.id}
                type="button"
                onClick={() => setMapLayer(layer.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
                  mapLayer === layer.id
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {layer.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => setShowInventorLinks((v) => !v)}
              className={`ml-2 inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
                showInventorLinks
                  ? 'bg-sky-50 text-sky-800 border-sky-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Inventor Cities &amp; Links</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHubRings((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border cursor-pointer transition-colors ${
                showHubRings
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>Hub Footprint Layer</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All TRL' },
                { id: '1-3', label: 'TRL 1–3' },
                { id: '4-6', label: 'TRL 4–6' },
                { id: '7-9', label: 'TRL 7–9' },
              ] as Array<{ id: TrlBandFilter; label: string }>
            ).map((band) => (
              <button
                key={band.id}
                type="button"
                onClick={() => setTrlFilter(band.id)}
                className={`px-2.5 py-1 text-[11px] font-medium rounded border cursor-pointer ${
                  trlFilter === band.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {band.label}
              </button>
            ))}
          </div>
        </div>

        {(actionError || uniqueGeocodeErrorList.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-md px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span>
                {actionError ||
                  `Unable to geocode ${uniqueGeocodeErrorList.length} address(es) (${uniqueGeocodeErrorList[0]?.msg || 'check Geocoding API enablement'}).`}
              </span>
            </div>
            {uniqueGeocodeErrorList.length > 0 && (
              <button
                type="button"
                onClick={handleRetryGeocoding}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-amber-300 rounded font-medium hover:bg-amber-100 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Split: Interactive Map Canvas + Postal Address Directory */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-lg p-3 space-y-2.5">
          <div className="flex items-center justify-between text-xs text-slate-600 px-1">
            <div className="flex items-center gap-3">
              <span className="font-mono tabular-nums font-medium text-slate-800">
                {plottedSites.length} Patent Site{plottedSites.length === 1 ? '' : 's'}
              </span>
              {showInventorLinks && (
                <span className="font-mono tabular-nums text-sky-700">
                  + {secondaryNodes.length} Inventor Hubs
                </span>
              )}
              {isGeocoding && (
                <span className="inline-flex items-center gap-1 text-blue-700">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Geocoding patent addresses…
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-sm bg-slate-700 inline-block" />
                Assignee Postal Site
              </span>
              {showInventorLinks && (
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" />
                  Inventor Residence
                </span>
              )}
            </div>
          </div>

          {!mapsApiKey ? (
            <div className="h-[560px] rounded-md border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center p-6 text-center space-y-2">
              <MapPin className="w-6 h-6 text-slate-400" />
              <div className="text-sm font-medium text-slate-800">
                Google Maps API key is not available yet
              </div>
              <p className="text-xs text-slate-500 max-w-md">
                Configure your Google Maps API key in the workspace settings and reload to display the interactive patent map layer.
              </p>
            </div>
          ) : (
            <div className="relative w-full h-[560px] rounded-md overflow-hidden border border-slate-200 bg-slate-100">
              <APIProvider apiKey={mapsApiKey} libraries={['marker']} language="en" region="US">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  mapTypeId={mapLayer}
                  defaultCenter={{ lat: 39.8283, lng: -98.5795 }}
                  defaultZoom={4}
                  gestureHandling="greedy"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  className="w-full h-full"
                >
                  <MapLayersAndCamera
                    sites={plottedSites}
                    secondaryNodes={secondaryNodes}
                    showInventorLinks={showInventorLinks}
                    showHubRings={showHubRings}
                    focusRequest={focusRequest}
                    fitNonce={fitNonce}
                  />

                  {plottedSites.map((site) => (
                    <SiteMarkerWithWindow
                      key={site.key}
                      site={site}
                      isSelected={
                        activeSiteKey === site.key ||
                        Boolean(selectedDoc && site.docs.some((d) => d.id === selectedDoc.id))
                      }
                      infoWindowOpen={activeSiteKey === site.key}
                      onSelectSite={(clickedSite) => {
                        setActiveSecondaryKey(null);
                        setActiveSiteKey(clickedSite.key);
                        onSelectDocId(clickedSite.primaryDoc.id);
                      }}
                      onCloseWindow={() => setActiveSiteKey(null)}
                      onOpenReader={onOpenReader}
                      onSelectDocId={onSelectDocId}
                    />
                  ))}

                  {showInventorLinks &&
                    secondaryNodes.map((node) => (
                      <SecondaryMarkerWithWindow
                        key={node.key}
                        node={node}
                        isOpen={activeSecondaryKey === node.key}
                        onOpen={() => {
                          setActiveSiteKey(null);
                          setActiveSecondaryKey(node.key);
                        }}
                        onClose={() => setActiveSecondaryKey(null)}
                      />
                    ))}
                </GoogleMap>
              </APIProvider>
            </div>
          )}
        </div>

        {/* Patent Postal Address Directory */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3 max-h-[626px] overflow-y-auto">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Patent Postal Records ({patentDocs.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Click a record to focus its geocoded pin or edit its postal address.
              </p>
            </div>
          </div>

          {patentDocs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No records match the current TRL filter.
            </div>
          ) : (
            <div className="space-y-2.5">
              {patentDocs.map((doc) => {
                const trl = resolveDocumentTrl(doc);
                const confBand = getConfidenceBand(trl.confidence);
                const rawAddress = doc.postalAddress?.trim() || '';
                const geo = rawAddress ? geocodeByAddress[rawAddress.toLowerCase()] : undefined;
                const isSelected = selectedDoc?.id === doc.id;
                const isEditing = editingDocId === doc.id;

                return (
                  <div
                    key={doc.id}
                    className={`rounded-md border p-3 space-y-2 transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/40'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleFocusDoc(doc)}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono tabular-nums text-[11px] font-semibold text-blue-700">
                            {doc.canonicalId}
                          </span>
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold text-white tabular-nums"
                            style={{ backgroundColor: trl.spec.hex }}
                          >
                            TRL {trl.level} · {trl.confidence}%
                          </span>
                          <span className="text-[10px] text-slate-500">{confBand.label}</span>
                        </div>
                        <div className="text-xs font-semibold text-slate-900 mt-1 line-clamp-2">
                          {doc.title}
                        </div>
                      </button>
                    </div>

                    <div className="text-[11px] text-slate-600 truncate">
                      {doc.organizations[0] || doc.creators[0] || 'Assignee / Author'}
                    </div>

                    {isEditing ? (
                      <div className="space-y-1.5 pt-1">
                        <input
                          type="text"
                          value={addressDraft}
                          onChange={(e) => setAddressDraft(e.target.value)}
                          placeholder="e.g. 21218 76th Ave S, Kent, WA 98032, USA"
                          className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded focus:outline-none focus:border-blue-600"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSaveManualAddress(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-blue-700 hover:bg-blue-800 rounded cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Plot Address</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDocId(null);
                              setAddressDraft('');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-slate-50 border border-slate-200/80 rounded p-2 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                              Postal Address
                            </div>
                            {rawAddress ? (
                              <div className="text-xs font-medium text-slate-900 break-words">
                                {geo?.formattedAddress || rawAddress}
                              </div>
                            ) : (
                              <div className="text-xs text-slate-500 italic">
                                No postal address attached yet
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDocId(doc.id);
                              setAddressDraft(rawAddress);
                            }}
                            title="Edit postal address"
                            className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer shrink-0"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>

                        {geo && (
                          <div className="text-[10px] font-mono tabular-nums text-slate-500">
                            {geo.lat.toFixed(4)}, {geo.lng.toFixed(4)} · {doc.postalAddressSource || geo.granularity}
                          </div>
                        )}

                        {doc.sourceType === 'patent' && !rawAddress && (
                          <button
                            type="button"
                            onClick={() => handleExtractAddress(doc)}
                            disabled={extractingDocId === doc.id}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {extractingDocId === doc.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Sparkles className="w-3 h-3" />
                            )}
                            <span>
                              {extractingDocId === doc.id
                                ? 'Reading patent front page…'
                                : 'Extract Postal Address from Patent'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {Array.isArray(doc.listedLocations) && doc.listedLocations.length > 1 && (
                      <div className="text-[11px] text-slate-500">
                        {doc.listedLocations.length} listed locations (
                        {Array.from(new Set(doc.listedLocations.map((l) => l.address))).join(' · ')})
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleFocusDoc(doc)}
                        disabled={!geo}
                        className="font-medium text-blue-700 hover:underline disabled:text-slate-400 disabled:no-underline cursor-pointer"
                      >
                        Focus Pin
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenReader(doc.id)}
                        className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        Open Reader &amp; 3D
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
