export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    // Health check
    if (path === "/" || path === "/health") {
      return new Response(JSON.stringify({
        status: "ok",
        service: "civic-pulse-api",
        version: "0.1.0",
        schema_version: "1.0.0",
        endpoints: [
          "/v1/energy/grid",
          "/v1/energy/generation",
          "/v1/weather/alerts",
          "/v1/hazards/seismic",
          "/v1/transit/micromobility",
          "/v1/pulse/summary",
          "/rss.xml",
          "/llms.txt"
        ]
      }, null, 2), {
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (path === "/llms.txt") {
      const llmsText = `# CivicPulse API
> Real-time open civic telemetry aggregator & public data normalizer (energy grid carbon, extreme weather alerts, seismic hazards, micromobility).

## Endpoints
- GET /v1/energy/grid: UK National Grid ESO carbon intensity & clean grid status.
- GET /v1/energy/generation: UK real-time fuel mix (wind, nuclear, solar, gas, etc.) & zero-carbon %.
- GET /v1/weather/alerts: US NWS active severe weather alerts.
- GET /v1/hazards/seismic: USGS significant earthquakes (>M4.0/tsunami alert).
- GET /v1/transit/micromobility: NYC Citi Bike GBFS station availability & e-bike ratio.
- GET /v1/pulse/summary: Aggregated cross-domain civic telemetry snapshot.
- GET /rss.xml: RSS 2.0 dispatch feed for newsrooms and investigative journalists.
`;
      return new Response(llmsText, {
        headers: { ...corsHeaders, "Content-Type": "text/plain; charset=utf-8" }
      });
    }

    try {
      if (path === "/v1/energy/grid") {
        const resp = await fetch("https://api.carbonintensity.org.uk/intensity");
        if (!resp.ok) throw new Error(`CarbonIntensity upstream HTTP ${resp.status}`);
        const data = await resp.json();
        const record = Array.isArray(data.data) ? data.data[0] : data.data;
        const actual = record?.intensity?.actual ?? record?.intensity?.forecast ?? 0;
        return new Response(JSON.stringify({
          schema_version: "1.0.0",
          domain: "energy_grid",
          timestamp: record?.to || new Date().toISOString(),
          metrics: {
            actual_gco2_kwh: actual,
            forecast_gco2_kwh: record?.intensity?.forecast ?? null,
            index_tier: record?.intensity?.index || "unknown",
            clean_grid_indicator: actual <= 100
          },
          provenance: "National Grid ESO (carbonintensity.org.uk)",
          status: "ok"
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (path === "/v1/energy/generation") {
        const resp = await fetch("https://api.carbonintensity.org.uk/generation");
        if (!resp.ok) throw new Error(`CarbonIntensity generation upstream HTTP ${resp.status}`);
        const data = await resp.json();
        const mix = data?.data?.generationmix || [];
        let zeroCarbon = 0;
        let fossil = 0;
        const fuels = {};
        for (const item of mix) {
          fuels[item.fuel] = item.perc;
          if (["wind", "solar", "nuclear", "hydro", "biomass"].includes(item.fuel)) zeroCarbon += item.perc;
          else if (["gas", "coal", "oil"].includes(item.fuel)) fossil += item.perc;
        }
        return new Response(JSON.stringify({
          schema_version: "1.0.0",
          domain: "generation_mix",
          timestamp: data?.data?.to || new Date().toISOString(),
          breakdown_percent: fuels,
          summary: {
            zero_carbon_total_pct: Math.round(zeroCarbon * 10) / 10,
            fossil_total_pct: Math.round(fossil * 10) / 10,
            primary_source: Object.entries(fuels).sort((a,b)=>b[1]-a[1])[0]?.[0] || "unknown"
          },
          provenance: "National Grid ESO",
          status: "ok"
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (path === "/v1/hazards/seismic") {
        const resp = await fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_month.geojson");
        if (!resp.ok) throw new Error(`USGS upstream HTTP ${resp.status}`);
        const data = await resp.json();
        const events = (data.features || []).slice(0, 15).map(f => ({
          event_id: f.id,
          magnitude: f.properties?.mag || 0,
          place: f.properties?.place || "Unknown",
          time: f.properties?.time ? new Date(f.properties.time).toISOString() : null,
          coordinates: {
            longitude: f.geometry?.coordinates?.[0] || 0,
            latitude: f.geometry?.coordinates?.[1] || 0,
            depth_km: f.geometry?.coordinates?.[2] || 0
          },
          tsunami_flag: Boolean(f.properties?.tsunami),
          alert_tier: f.properties?.alert || "none",
          significance_score: f.properties?.sig || 0,
          url: f.properties?.url || ""
        }));
        return new Response(JSON.stringify({
          schema_version: "1.0.0",
          domain: "seismic_activity",
          total_events: events.length,
          events,
          provenance: "USGS Earthquake Hazards Program",
          status: "ok"
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (path === "/v1/transit/micromobility") {
        const resp = await fetch("https://gbfs.lyft.com/gbfs/1.1/bkn/en/station_status.json");
        if (!resp.ok) throw new Error(`GBFS upstream HTTP ${resp.status}`);
        const data = await resp.json();
        const stations = data?.data?.stations || [];
        let totalBikes = 0;
        let totalEbikes = 0;
        let totalDocks = 0;
        let active = 0;
        for (const s of stations) {
          if (s.is_renting === 1) {
            active++;
            totalBikes += (s.num_bikes_available || 0);
            totalEbikes += (s.num_ebikes_available || 0);
            totalDocks += (s.num_docks_available || 0);
          }
        }
        return new Response(JSON.stringify({
          schema_version: "1.0.0",
          domain: "transit_micromobility",
          timestamp: new Date().toISOString(),
          metrics: {
            active_renting_stations: active,
            total_bikes_available: totalBikes,
            total_ebikes_available: totalEbikes,
            total_docks_available: totalDocks,
            ebike_share_pct: totalBikes > 0 ? Math.round((totalEbikes / totalBikes) * 1000) / 10 : 0
          },
          provenance: "Citi Bike NYC GBFS (gbfs.lyft.com)",
          status: "ok"
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (path === "/v1/pulse/summary" || path === "/rss.xml") {
        const [gridRes, genRes, eqRes] = await Promise.allSettled([
          fetch("https://api.carbonintensity.org.uk/intensity").then(r => r.json()),
          fetch("https://api.carbonintensity.org.uk/generation").then(r => r.json()),
          fetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_month.geojson").then(r => r.json())
        ]);

        const gridData = gridRes.status === "fulfilled" ? gridRes.value : null;
        const genData = genRes.status === "fulfilled" ? genRes.value : null;
        const eqData = eqRes.status === "fulfilled" ? eqRes.value : null;

        const record = Array.isArray(gridData?.data) ? gridData.data[0] : gridData?.data;
        const actual = record?.intensity?.actual ?? record?.intensity?.forecast ?? 0;
        const mix = genData?.data?.generationmix || [];
        let zeroCarbon = 0;
        let fossil = 0;
        for (const m of mix) {
          if (["wind", "solar", "nuclear", "hydro", "biomass"].includes(m.fuel)) zeroCarbon += m.perc;
          else if (["gas", "coal", "oil"].includes(m.fuel)) fossil += m.perc;
        }

        const topEq = (eqData?.features || [])[0];

        if (path === "/rss.xml") {
          const nowStr = new Date().toUTCString();
          const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>CivicPulse Live Public Telemetry</title>
    <link>https://themoonlightlabs.github.io/civic-pulse/</link>
    <description>Real-time open civic telemetry feed covering energy grid carbon intensity, extreme weather warnings, and seismic hazards for journalists and civic watchdogs.</description>
    <language>en-us</language>
    <lastBuildDate>${nowStr}</lastBuildDate>
    <atom:link href="https://themoonlightlabs.github.io/civic-pulse/rss.xml" rel="self" type="application/rss+xml"/>
    <item>
      <title>Grid Carbon Intensity: ${actual} gCO2/kWh (${record?.intensity?.index || 'normal'})</title>
      <description>UK National Grid ESO reports carbon intensity of ${actual} gCO2/kWh. Clean grid status: ${actual <= 100 ? 'CLEAN (&lt;=100g)' : 'HIGH EMISSION'}.</description>
      <pubDate>${nowStr}</pubDate>
      <guid isPermaLink="false">civic-grid-${record?.to || Date.now()}</guid>
    </item>
    <item>
      <title>Generation Mix: ${Math.round(zeroCarbon*10)/10}% Zero-Carbon Electricity</title>
      <description>Clean generation accounts for ${Math.round(zeroCarbon*10)/10}% of total supply. Fossil fuel share: ${Math.round(fossil*10)/10}%.</description>
      <pubDate>${nowStr}</pubDate>
      <guid isPermaLink="false">civic-genmix-${genData?.data?.to || Date.now()}</guid>
    </item>
    ${topEq ? `
    <item>
      <title>Seismic Event: M${topEq.properties?.mag} - ${(topEq.properties?.place || '').replace(/&/g, '&amp;')}</title>
      <description>Significant earthquake detected: Magnitude ${topEq.properties?.mag} at ${(topEq.properties?.place || '').replace(/&/g, '&amp;')}. Depth: ${topEq.geometry?.coordinates?.[2] || 0}km. Tsunami warning: ${topEq.properties?.tsunami ? 'YES' : 'NO'}.</description>
      <pubDate>${new Date(topEq.properties?.time || Date.now()).toUTCString()}</pubDate>
      <guid isPermaLink="false">${topEq.id}</guid>
    </item>` : ''}
  </channel>
</rss>`;
          return new Response(rss, {
            headers: { ...corsHeaders, "Content-Type": "application/xml; charset=utf-8" }
          });
        }

        return new Response(JSON.stringify({
          schema_version: "1.0.0",
          timestamp: new Date().toISOString(),
          grid: {
            actual_gco2_kwh: actual,
            clean_grid_indicator: actual <= 100,
            zero_carbon_total_pct: Math.round(zeroCarbon * 10) / 10
          },
          seismic: topEq ? {
            magnitude: topEq.properties?.mag,
            place: topEq.properties?.place,
            tsunami: Boolean(topEq.properties?.tsunami)
          } : null,
          status: "ok"
        }, null, 2), {
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      return new Response(JSON.stringify({ error: "Endpoint not found", status: 404 }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    } catch (err) {
      return new Response(JSON.stringify({ error: err.message, status: 500 }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }
  }
};
