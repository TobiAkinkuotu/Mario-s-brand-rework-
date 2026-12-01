# Mario Collections — Live Storefront & Solo Admin Portal

Reworked e-commerce storefront and solo merchant admin portal for **Mario Collections** (Babcock University rentals & bespoke attire).

## Features
- **Live Storefront (`/`)**: 3-column luxury grid, 8 category tabs, explicit **Buy Only** / **Rent Only** / **Buy or Rent** disclosure badges, upfront refundable security deposit breakdown, verified customer reviews, and direct bank transfer + Babcock Hall rental form.
- **Solo Admin Portal (`/admin.html`)**: Collapsible sidebar, live SQLite dashboard metrics, incoming Babcock orders & transfer receipt verification, blog-style outfit uploader with smart category sizing, and 1-tap `In Stock` / `Out of Stock` + price editing.
- **Backend API (`/api/*`)**: Python REST API (`server.py` locally with SQLite; `api/index.py` serverless on Vercel).

## Run Locally
```bash
python3 server.py
# Storefront: http://localhost:3031/
# Admin:      http://localhost:3031/admin.html
```

## Run Automated E2E Tests
```bash
python3 test_e2e.py http://localhost:3031
```
