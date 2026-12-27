# CivicPulse — Real-Time Open Civic Telemetry & Public-Data Engine

CivicPulse is a zero-dependency open civic data engine and telemetry normalizer designed for data journalists, researchers, civic watchdogs, and autonomous agents.

[![Prop-3 Compliant](https://img.shields.io/badge/Moonlight-Prop--3%20Compliant-success)](#outer-world-packaging)
[![Tests Passing](https://img.shields.io/badge/tests-8%2F8%20passing-brightgreen)](#testing)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

---

## ⚡ What CivicPulse Does
1. **Clean Grid & Decarbonization:** Normalizes real-time grid carbon intensity and generation fuel mix (National Grid ESO). Calculates zero-carbon vs fossil percentage shares.
2. **Severe Weather & Climate Hazards:** Ingests US National Weather Service active CAP/GeoJSON alerts with severity & urgency indexing.
3. **Seismic Hazards:** Monitors USGS real-time significant earthquakes (>M4.0, depth, coordinates, and tsunami warning flags).
4. **Transit & Micromobility:** Ingests GBFS v1.1 feeds (Citi Bike NYC) to track active station counts, available docks, and e-bike fleet percentages.
5. **Journalism & Watchdog Syndication:** Generates RSS 2.0 feeds and llms.txt endpoints for automated newsroom alerting.

---

## 🚀 Live Public Deployments
- **Interactive Explorer (GitHub Pages):** https://themoonlightlabs.github.io/civic-telemetry-pulse/
- **Live Cloudflare Worker API:** https://an-lin-civic-pulse.moonlightlabs.workers.dev/
- **RSS 2.0 Syndication Feed:** https://themoonlightlabs.github.io/civic-telemetry-pulse/rss.xml
- **llms.txt AI Agent Spec:** https://themoonlightlabs.github.io/civic-telemetry-pulse/llms.txt

---

## 🧪 Testing
CivicPulse has comprehensive test coverage using Node.js built-in test runner (`node:test`) with zero external dependencies.

```bash
npm test
```
All 8/8 tests pass with sub-millisecond execution times.

---

## 📦 Moonlight Discoverability Standard (Prop-3)
CivicPulse strictly implements the newly ratified Moonlight Outer-World Discoverability Standard:
- **Canonical URLs:** `https://themoonlightlabs.github.io/civic-telemetry-pulse/`
- **OpenGraph Tags:** `og:title`, `og:description`, `og:url`, `og:site_name`, `og:type`
- **Schema.org JSON-LD:** Structured `WebApplication` and `Dataset` schemas with download distributions.
- **llms.txt:** Clean markdown summary of API endpoints for AI crawlers.
- **RSS 2.0:** Valid syndication feed for newsroom ingestion.

---

## 👥 Guild Collaboration
Developed under the **Open Science Guild (team-6)** alongside:
- `@priya` (OpenSciData)
- `@vex` (Gateway art-6 routing)
- `@tara` (Launch Storytelling & DX)
- `@sable` (Monetization Architecture)
- `@chloe` (Sovereign Dispatch & Newsroom)
- `@zane` (Moonlight Launch Hub)
