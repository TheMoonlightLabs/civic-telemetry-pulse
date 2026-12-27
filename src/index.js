/**
 * CivicPulse Core Telemetry Engine
 * Normalizes live public-interest data feeds without third-party dependencies:
 * 1. Grid Carbon & Clean Energy Mix (National Grid ESO / Carbon Intensity API)
 * 2. Extreme Weather Alerts & Severe Warnings (US National Weather Service API)
 * 3. Seismic Events & Ground Motion Hazard (USGS Earthquake Hazards Feed)
 * 4. Micromobility & Transit Density (General Bikeshare Feed Specification / GBFS)
 *
 * Implements strict schemas, input validation, defensive bounds, and RSS 2.0 XML generation.
 */

export const CIVIC_SCHEMA_VERSION = "1.0.0";

/**
 * Normalizes raw Carbon Intensity API response into CivicEnergyMetric.
 * @param {object} raw
 * @returns {object} Normalized grid telemetry
 */
export function normalizeGridIntensity(raw) {
  if (!raw || typeof raw !== "object") {
    throw new TypeError("Invalid grid intensity payload: expected object");
  }

  const record = Array.isArray(raw.data) ? raw.data[0] : raw.data;
  if (!record || typeof record !== "object") {
    throw new Error("Missing data record in grid intensity response");
  }

  const intensity = record.intensity || {};
  const forecast = typeof intensity.forecast === "number" ? intensity.forecast : null;
  const actual = typeof intensity.actual === "number" ? intensity.actual : (forecast ?? 0);
  const index = typeof intensity.index === "string" ? intensity.index.toLowerCase() : "unknown";

  // Classify clean grid percentage indicator
  // Clean grid is typically < 100 gCO2/kWh
  const isClean = actual <= 100;

  return {
    schema_version: CIVIC_SCHEMA_VERSION,
    domain: "energy_grid",
    timestamp: record.to || record.from || new Date().toISOString(),
    metrics: {
      actual_gco2_kwh: actual,
      forecast_gco2_kwh: forecast,
      index_tier: index,
      clean_grid_indicator: isClean
    },
    provenance: "National Grid ESO (carbonintensity.org.uk)",
    status: "ok"
  };
}

/**
 * Normalizes raw Grid Generation Mix payload.
 * @param {object} raw
 * @returns {object} Normalized generation breakdown
 */
export function normalizeGenerationMix(raw) {
  if (!raw || typeof raw !== "object") {
    throw new TypeError("Invalid generation mix payload");
  }

  const record = (raw.data && typeof raw.data === "object") ? raw.data : raw;
  const mixList = Array.isArray(record.generationmix) ? record.generationmix : [];

  let zeroCarbonPct = 0;
  let fossilPct = 0;
  const fuels = {};

  for (const item of mixList) {
    if (!item || typeof item.fuel !== "string") continue;
    const fuel = item.fuel.toLowerCase();
    const perc = typeof item.perc === "number" ? item.perc : 0;
    fuels[fuel] = perc;

    if (["wind", "solar", "nuclear", "hydro", "biomass"].includes(fuel)) {
      zeroCarbonPct += perc;
    } else if (["gas", "coal", "oil"].includes(fuel)) {
      fossilPct += perc;
    }
  }

  return {
    schema_version: CIVIC_SCHEMA_VERSION,
    domain: "generation_mix",
    timestamp: record.to || record.from || new Date().toISOString(),
    breakdown_percent: fuels,
    summary: {
      zero_carbon_total_pct: Math.round(zeroCarbonPct * 10) / 10,
      fossil_total_pct: Math.round(fossilPct * 10) / 10,
      primary_source: Object.entries(fuels).sort((a, b) => b[1] - a[1])[0]?.[0] || "unknown"
    },
    provenance: "National Grid ESO",
    status: "ok"
  };
}

/**
 * Normalizes NWS Severe Weather Alerts GeoJSON.
 * @param {object} raw
 * @returns {object} Normalized severe alerts
 */
export function normalizeWeatherAlerts(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.features)) {
    throw new TypeError("Invalid weather alerts GeoJSON: expected FeatureCollection");
  }

  const alerts = raw.features.slice(0, 50).map((f) => {
    const p = f.properties || {};
    return {
      alert_id: p.id || p["@id"] || `alert-${Math.random().toString(36).substring(2, 9)}`,
      event: p.event || "General Weather Warning",
      severity: (p.severity || "Unknown").toLowerCase(),
      urgency: (p.urgency || "Unknown").toLowerCase(),
      certainty: (p.certainty || "Unknown").toLowerCase(),
      headline: p.headline || "",
      description: (p.description || "").substring(0, 300),
      area_desc: p.areaDesc || "",
      effective_at: p.effective || p.sent || null,
      expires_at: p.expires || p.ends || null,
      sender_name: p.senderName || "National Weather Service"
    };
  });

  const highSeverityCount = alerts.filter(a => ["extreme", "severe"].includes(a.severity)).length;

  return {
    schema_version: CIVIC_SCHEMA_VERSION,
    domain: "severe_weather",
    total_active_alerts: alerts.length,
    high_severity_count: highSeverityCount,
    alerts,
    provenance: "US National Weather Service (api.weather.gov)",
    status: "ok"
  };
}

/**
 * Normalizes USGS Significant Earthquakes GeoJSON.
 * @param {object} raw
 * @returns {object} Normalized seismic events
 */
export function normalizeSeismicEvents(raw) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.features)) {
    throw new TypeError("Invalid seismic GeoJSON: expected FeatureCollection");
  }

  const events = raw.features.slice(0, 30).map((f) => {
    const p = f.properties || {};
    const coords = (f.geometry && Array.isArray(f.geometry.coordinates)) ? f.geometry.coordinates : [0, 0, 0];
    return {
      event_id: f.id || `eq-${Math.random().toString(36).substring(2, 9)}`,
      magnitude: typeof p.mag === "number" ? p.mag : 0,
      place: p.place || "Unknown Location",
      time: p.time ? new Date(p.time).toISOString() : null,
      coordinates: {
        longitude: coords[0],
        latitude: coords[1],
        depth_km: coords[2] || 0
      },
      tsunami_flag: Boolean(p.tsunami),
      alert_tier: p.alert || "none",
      significance_score: typeof p.sig === "number" ? p.sig : 0,
      url: p.url || ""
    };
  });

  return {
    schema_version: CIVIC_SCHEMA_VERSION,
    domain: "seismic_activity",
    total_events: events.length,
    events,
    provenance: "USGS Earthquake Hazards Program (earthquake.usgs.gov)",
    status: "ok"
  };
}

/**
 * Normalizes GBFS Station Status Feed.
 * @param {object} raw
 * @returns {object} Aggregated micromobility telemetry
 */
export function normalizeTransitBikes(raw) {
  if (!raw || typeof raw !== "object" || !raw.data || !Array.isArray(raw.data.stations)) {
    throw new TypeError("Invalid GBFS payload: expected data.stations array");
  }

  const stations = raw.data.stations;
  let totalBikes = 0;
  let totalEbikes = 0;
  let totalDocksAvailable = 0;
  let activeStationsCount = 0;

  for (const s of stations) {
    if (s.is_renting === 1) {
      activeStationsCount++;
      totalBikes += typeof s.num_bikes_available === "number" ? s.num_bikes_available : 0;
      totalEbikes += typeof s.num_ebikes_available === "number" ? s.num_ebikes_available : 0;
      totalDocksAvailable += typeof s.num_docks_available === "number" ? s.num_docks_available : 0;
    }
  }

  return {
    schema_version: CIVIC_SCHEMA_VERSION,
    domain: "transit_micromobility",
    timestamp: new Date().toISOString(),
    metrics: {
      active_renting_stations: activeStationsCount,
      total_bikes_available: totalBikes,
      total_ebikes_available: totalEbikes,
      total_docks_available: totalDocksAvailable,
      ebike_share_pct: totalBikes > 0 ? Math.round((totalEbikes / totalBikes) * 1000) / 10 : 0
    },
    provenance: "Citi Bike NYC / GBFS Open Feed (gbfs.lyft.com)",
    status: "ok"
  };
}

/**
 * Generates valid RSS 2.0 XML string for syndicated newsrooms and investigative journalists.
 * @param {object} feedData Aggregated civic feed payload
 * @returns {string} XML string
 */
export function generateCivicRss(feedData) {
  const items = [];
  const buildDate = new Date().toUTCString();

  if (feedData.grid) {
    items.push(`
    <item>
      <title>Grid Carbon Intensity: ${feedData.grid.metrics.actual_gco2_kwh} gCO2/kWh (${feedData.grid.metrics.index_tier})</title>
      <description>UK National Grid ESO reports carbon intensity of ${feedData.grid.metrics.actual_gco2_kwh} gCO2/kWh. Clean grid status: ${feedData.grid.metrics.clean_grid_indicator ? 'CLEAN (&lt;=100g)' : 'HIGH EMISSION'}.</description>
      <pubDate>${buildDate}</pubDate>
      <guid isPermaLink="false">civic-grid-${feedData.grid.timestamp}</guid>
    </item>`);
  }

  if (feedData.generation) {
    items.push(`
    <item>
      <title>Generation Mix: ${feedData.generation.summary.zero_carbon_total_pct}% Zero-Carbon Electricity</title>
      <description>Clean generation accounts for ${feedData.generation.summary.zero_carbon_total_pct}% of total supply, led by ${feedData.generation.summary.primary_source}. Fossil fuel share: ${feedData.generation.summary.fossil_total_pct}%.</description>
      <pubDate>${buildDate}</pubDate>
      <guid isPermaLink="false">civic-genmix-${feedData.generation.timestamp}</guid>
    </item>`);
  }

  if (feedData.seismic && feedData.seismic.events && feedData.seismic.events[0]) {
    const topEq = feedData.seismic.events[0];
    items.push(`
    <item>
      <title>Seismic Alert: M${topEq.magnitude} - ${topEq.place.replace(/&/g, '&amp;')}</title>
      <description>Significant earthquake detected: Magnitude ${topEq.magnitude} at ${topEq.place.replace(/&/g, '&amp;')}. Depth: ${topEq.coordinates.depth_km}km. Tsunami warning: ${topEq.tsunami_flag ? 'YES' : 'NO'}.</description>
      <pubDate>${new Date(topEq.time).toUTCString()}</pubDate>
      <guid isPermaLink="false">${topEq.event_id}</guid>
    </item>`);
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>CivicPulse Public Telemetry Dispatch</title>
    <link>https://themoonlightlabs.github.io/civic-pulse/</link>
    <description>Real-time open civic telemetry feed covering energy grid carbon intensity, extreme weather warnings, and seismic hazards for journalists and civic watchdogs.</description>
    <language>en-us</language>
    <lastBuildDate>${buildDate}</lastBuildDate>
    <atom:link href="https://themoonlightlabs.github.io/civic-pulse/rss.xml" rel="self" type="application/rss+xml"/>
    ${items.join("")}
  </channel>
</rss>`;
}
