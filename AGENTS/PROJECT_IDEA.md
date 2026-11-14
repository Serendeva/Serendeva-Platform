# Séréndeva — Project Idea

> **AI-Powered Digital Wardrobe & Fashion Intelligence Platform**

---

## 1. Problem Statement

Modern consumers face several persistent fashion challenges:

1. **Wardrobe Blindness** — People own 50–100+ garments but habitually rotate through the same 10–15 items, leading to waste and repetitive looks.
2. **Size Uncertainty** — Online clothing purchases have a **30–40% return rate**, primarily due to sizing mismatches. Shoppers cannot know whether an XL from Brand A fits like an L from Brand B.
3. **Occasion Paralysis** — When events arise (weddings, interviews, parties), users struggle to plan outfits that are weather-appropriate, context-aware (indoor/outdoor, day/night), and color-coordinated with their skin tone.
4. **Vendor Disconnect** — Fashion brands lack insight into what consumers actually own, prefer, and need, making their recommendations generic and conversion rates low.

---

## 2. Solution Overview

**Séréndeva** is a mobile-first AI platform that digitizes the user's physical wardrobe, generates size-accurate 3D avatars, and provides intelligent, context-aware outfit recommendations from both their closet and partnered vendors.

### Core Value Proposition

| For Consumers (B2C) | For Fashion Brands (B2B) |
|---|---|
| Digitize your entire closet | Access anonymized fashion intelligence |
| See yourself wearing any outfit via 3D avatar & AR | Understand real wardrobe gaps in your target market |
| Know your exact size in every brand | Reduce return rates with accurate size matching |
| Get daily & event-based outfit suggestions | Increase conversions through personalized recommendations |
| Never repeat the same look | Sell the recommendation model as a service |

---

## 3. Two-Stage Development Roadmap

### Stage 1 — Personal Closet Digitization (MVP)

**Goal:** Build the core consumer experience.

| Feature | Description |
|---|---|
| **Wardrobe Digitization** | Users photograph garments placed on a flat surface → AI removes background, classifies category/color/style, and catalogs them |
| **3D Avatar Creation** | Users upload full-body photos OR manually enter measurements → system generates a parametric 3D mesh avatar with accurate proportions |
| **3D Garment Generation** | From flat-lay photos, generate physics-aware 3D garment models with proper draping, texture, and scale |
| **Virtual Try-On (Avatar)** | Dress the avatar in owned garments; avatar supports actions (walk, jump, turn) to see how clothes move |
| **AR Try-On** | Open camera → see garments overlaid on your real body using ARKit/ARCore |
| **Style Intelligence** | AI suggests daily outfits avoiding repetition, considering color harmony and user preferences |
| **Outfit Calendar** | Schedule outfits on a calendar; integrate with Google Calendar via MCP/SDK |
| **Size Estimation** | From photos + measurements, determine the user's size across standardized sizing charts |

### Stage 2 — B2B Fashion Intelligence Platform

**Goal:** Monetize through vendor partnerships and the recommendation model.

| Feature | Description |
|---|---|
| **Vendor Catalog Integration** | Partner brands upload their product catalogs (with 3D assets or flat-lay photos we process) |
| **Cross-Vendor Size Mapping** | Our system maps the user's body measurements to each vendor's specific sizing → "This XL from Zara fits you like an L from H&M" |
| **Event-Aware Recommendations** | For upcoming calendar events, suggest outfits from both closet AND vendor catalogs, considering: weather at event location, time of day, indoor/outdoor, dress code, skin tone |
| **Delivery-Aware Suggestions** | Only suggest vendor items that can be delivered before the event date |
| **Vendor Redirect & Attribution** | Users see the outfit on their avatar → click to purchase → redirected to vendor's site with tracking |
| **Fashion Intelligence Model (FIM)** | In-house trained recommendation model (separate repository) that learns user preferences, style patterns, body-type-to-style correlations → sold as a B2B API (like Google AdSense for fashion) |
| **B2B Analytics Portal** | Next.js web portal for vendors to view anonymized trend data, recommendation metrics, and conversion analytics |

---

## 4. Core Technical Challenges

### 4.1 Size Accuracy Problem

The hardest problem in the project. Two sub-problems:

1. **User Measurement Accuracy** — Different phone cameras have different lenses, focal lengths, sensor sizes, and lens distortion profiles. A photo taken on an iPhone 16 Pro vs. a budget Android will produce different perspective distortions.
   - **Mitigation:** Use a calibration reference (A4 paper / credit card) in frame, apply lens distortion correction per device model, offer manual measurement entry as fallback.

2. **Garment-to-Body Fit Simulation** — A "Medium" shirt from Brand A has different measurements than Brand B. We need to simulate how fabric drapes on the avatar considering stretch, weight, and cut.
   - **Mitigation:** Partner with vendors to get actual measurement data per SKU. Use cloth physics simulation to show realistic fit/tightness on the avatar.

### 4.2 3D Generation from 2D Photos

- **Garments:** User places clothing on a flat surface → we capture multiple angles OR single image → generate 3D mesh with proper UV mapping and cloth physics properties.
- **Avatars:** User takes photos (front + side) → we detect body landmarks → generate parametric mesh → scale to user's measurements.

### 4.3 Real-Time AR Performance

- AR try-on must maintain **60 FPS** on modern devices.
- Heavy 3D rendering requires native modules (Kotlin/Swift) with JSI bridge to React Native — no JS bridge latency.
- 3D assets must be LOD-optimized for mobile delivery.

### 4.4 Fashion AI Model

- Hybrid architecture: Collaborative Filtering + Content-Based (visual features via CNN/ViT) + Context-Aware (weather, occasion, skin tone).
- Trained on user interaction data: likes, wears, skips, purchases.
- Must handle cold-start for new users (content-based fallback using visual attributes).
- The model itself is a **product** — sold to external fashion platforms as a service.

---

## 5. User Roles

| Role | Platform | Capabilities |
|---|---|---|
| **Consumer** | Mobile App (React Native), mobile only; the website has no consumer features | Digitize wardrobe, create avatar, try-on, get suggestions, schedule outfits |
| **Brand Partner** | Vendor portal on the web (Next.js), vendors only | Upload catalogs, view analytics, manage product listings, access recommendation API |
| **System Admin** | Admin tooling (Bull Board and account deactivation); not part of the vendor portal | User moderation, taxonomy management, system health monitoring, queue management |

---

## 6. Revenue Model

| Stream | Description |
|---|---|
| **Vendor Commissions** | Affiliate/referral fee when users purchase through our redirect links |
| **FIM API Licensing** | Fashion Intelligence Model sold as a B2B SaaS API (monthly/per-request pricing) |
| **Premium Consumer Subscription** | Advanced features: unlimited AR try-ons, priority 3D processing, exclusive style insights |
| **Vendor Analytics Subscription** | Paid tiers for deeper anonymized consumer trend data |

---

## 7. Key Differentiators

1. **Size-Accurate Virtual Try-On** — Not just visual overlay; actual physics-based fit simulation showing tightness, looseness, and draping.
2. **Cross-Vendor Size Intelligence** — "Your size in Brand X is M, in Brand Y it's L" — no other platform does this at scale.
3. **Event-Aware, Closet-First Recommendations** — Suggests from what you already own first, then fills gaps from vendors (not just a shopping engine).
4. **B2B Model as a Product** — The recommendation engine itself is a sellable product, not just an internal tool.
5. **Daily Non-Repetition** — Actively tracks what you've worn and ensures variety.

---

## 8. Exclusions (Out of Scope)

- Physical logistics / package delivery management
- Direct payment gateway processing (we redirect to vendor sites)
- Social features / outfit sharing (Phase 3 consideration)
- Brick-and-mortar store integration (Phase 3 consideration)
