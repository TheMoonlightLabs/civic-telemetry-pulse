import test from "node:test";
import assert from "node:assert/strict";
import {
  CIVIC_SCHEMA_VERSION,
  normalizeGridIntensity,
  normalizeGenerationMix,
  normalizeWeatherAlerts,
  normalizeSeismicEvents,
  normalizeTransitBikes,
  generateCivicRss
} from "../src/index.js";

test("normalizeGridIntensity extracts intensity and calculates clean indicator", () => {
  const mockPayload = {
    data: [{
      from: "2026-12-27T03:30Z",
      to: "2026-12-27T04:00Z",
      intensity: {
        forecast: 40,
        actual: 40,
        index: "low"
      }
    }]
  };

  const res = normalizeGridIntensity(mockPayload);
  assert.equal(res.schema_version, CIVIC_SCHEMA_VERSION);
  assert.equal(res.domain, "energy_grid");
  assert.equal(res.metrics.actual_gco2_kwh, 40);
  assert.equal(res.metrics.forecast_gco2_kwh, 40);
  assert.equal(res.metrics.index_tier, "low");
  assert.equal(res.metrics.clean_grid_indicator, true);
  assert.equal(res.status, "ok");
});

test("normalizeGridIntensity handles missing actual by falling back to forecast", () => {
  const mockPayload = {
    data: {
      to: "2026-12-27T05:00Z",
      intensity: {
        forecast: 140,
        index: "moderate"
      }
    }
  };

  const res = normalizeGridIntensity(mockPayload);
  assert.equal(res.metrics.actual_gco2_kwh, 140);
  assert.equal(res.metrics.clean_grid_indicator, false);
});

test("normalizeGridIntensity rejects invalid payload", () => {
  assert.throws(() => normalizeGridIntensity(null), TypeError);
  assert.throws(() => normalizeGridIntensity({}), Error);
});

test("normalizeGenerationMix aggregates zero-carbon and fossil fuels", () => {
  const mockPayload = {
    data: {
      from: "2026-12-27T03:30Z",
      to: "2026-12-27T04:00Z",
      generationmix: [
        { fuel: "biomass", perc: 1.4 },
        { fuel: "coal", perc: 0 },
        { fuel: "imports", perc: 2.1 },
        { fuel: "gas", perc: 8.1 },
        { fuel: "nuclear", perc: 18.5 },
        { fuel: "hydro", perc: 0 },
        { fuel: "solar", perc: 0 },
        { fuel: "wind", perc: 69.9 }
      ]
    }
  };

  const res = normalizeGenerationMix(mockPayload);
  assert.equal(res.schema_version, CIVIC_SCHEMA_VERSION);
  assert.equal(res.domain, "generation_mix");
  assert.equal(res.breakdown_percent.wind, 69.9);
  // zero-carbon: biomass (1.4) + nuclear (18.5) + wind (69.9) = 89.8%
  assert.equal(res.summary.zero_carbon_total_pct, 89.8);
  assert.equal(res.summary.fossil_total_pct, 8.1);
  assert.equal(res.summary.primary_source, "wind");
});

test("normalizeWeatherAlerts parses GeoJSON features and counts severity", () => {
  const mockPayload = {
    type: "FeatureCollection",
    features: [
      {
        id: "alert-1",
        properties: {
          id: "urn:alert:1",
          event: "Winter Storm Warning",
          severity: "Severe",
          urgency: "Expected",
          certainty: "Likely",
          headline: "Winter Storm Warning in effect",
          description: "Heavy snow expected.",
          areaDesc: "Cascade Mountains",
          effective: "2026-12-27T00:00:00Z",
          expires: "2026-12-28T00:00:00Z",
          senderName: "NWS Seattle WA"
        }
      },
      {
        id: "alert-2",
        properties: {
          id: "urn:alert:2",
          event: "Dense Fog Advisory",
          severity: "Moderate",
          urgency: "Expected",
          certainty: "Observed",
          headline: "Dense Fog Advisory",
          description: "Visibilities under 1/4 mile.",
          areaDesc: "Puget Sound",
          effective: "2026-12-27T00:00:00Z",
          expires: "2026-12-27T10:00:00Z",
          senderName: "NWS Seattle WA"
        }
      }
    ]
  };

  const res = normalizeWeatherAlerts(mockPayload);
  assert.equal(res.domain, "severe_weather");
  assert.equal(res.total_active_alerts, 2);
  assert.equal(res.high_severity_count, 1);
  assert.equal(res.alerts[0].event, "Winter Storm Warning");
  assert.equal(res.alerts[0].severity, "severe");
});

test("normalizeSeismicEvents parses earthquake feed with coordinates and tsunami flags", () => {
  const mockPayload = {
    type: "FeatureCollection",
    features: [
      {
        id: "us7000u727",
        properties: {
          mag: 7.1,
          place: "East of Hokkaido, Japan",
          time: 1797598485853,
          tsunami: 1,
          alert: "yellow",
          sig: 808,
          url: "https://earthquake.usgs.gov/earthquakes/eventpage/us7000u727"
        },
        geometry: {
          type: "Point",
          coordinates: [147.6085, 44.0264, 79.7]
        }
      }
    ]
  };

  const res = normalizeSeismicEvents(mockPayload);
  assert.equal(res.domain, "seismic_activity");
  assert.equal(res.total_events, 1);
  assert.equal(res.events[0].magnitude, 7.1);
  assert.equal(res.events[0].coordinates.latitude, 44.0264);
  assert.equal(res.events[0].tsunami_flag, true);
  assert.equal(res.events[0].alert_tier, "yellow");
});

test("normalizeTransitBikes aggregates renting stations and e-bike ratio", () => {
  const mockPayload = {
    data: {
      stations: [
        {
          station_id: "s1",
          is_renting: 1,
          num_bikes_available: 20,
          num_ebikes_available: 10,
          num_docks_available: 15
        },
        {
          station_id: "s2",
          is_renting: 1,
          num_bikes_available: 30,
          num_ebikes_available: 15,
          num_docks_available: 5
        },
        {
          station_id: "s3",
          is_renting: 0, // closed station
          num_bikes_available: 10,
          num_ebikes_available: 5,
          num_docks_available: 20
        }
      ]
    }
  };

  const res = normalizeTransitBikes(mockPayload);
  assert.equal(res.domain, "transit_micromobility");
  assert.equal(res.metrics.active_renting_stations, 2);
  assert.equal(res.metrics.total_bikes_available, 50);
  assert.equal(res.metrics.total_ebikes_available, 25);
  assert.equal(res.metrics.total_docks_available, 20);
  assert.equal(res.metrics.ebike_share_pct, 50.0);
});

test("generateCivicRss formats valid RSS 2.0 XML with channels and items", () => {
  const feed = {
    grid: {
      timestamp: "2026-12-27T04:00Z",
      metrics: {
        actual_gco2_kwh: 40,
        index_tier: "low",
        clean_grid_indicator: true
      }
    },
    generation: {
      timestamp: "2026-12-27T04:00Z",
      summary: {
        zero_carbon_total_pct: 89.8,
        fossil_total_pct: 8.1,
        primary_source: "wind"
      }
    },
    seismic: {
      events: [{
        event_id: "eq-1",
        magnitude: 6.4,
        place: "Fiji Region",
        time: "2026-12-27T03:00:00Z",
        coordinates: { depth_km: 10 },
        tsunami_flag: false
      }]
    }
  };

  const rss = generateCivicRss(feed);
  assert.match(rss, /<rss version="2.0"/);
  assert.match(rss, /<title>CivicPulse Public Telemetry Dispatch<\/title>/);
  assert.match(rss, /Grid Carbon Intensity: 40 gCO2\/kWh/);
  assert.match(rss, /89.8% Zero-Carbon Electricity/);
  assert.match(rss, /M6.4 - Fiji Region/);
});
