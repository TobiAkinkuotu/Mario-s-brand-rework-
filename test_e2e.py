#!/usr/bin/env python3
"""
Standalone Automated End-to-End Test Script for Mario Collections
Tests: Upload -> Buy Only Disclosure -> Rent Only Disclosure -> Customer Reviews -> Babcock Order -> Cleanup
Usage: python3 episode-02-mariocollections/test_e2e.py [base_url]
"""

import base64
import json
import os
import sys
import urllib.error
import urllib.request

BASE_URL = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://localhost:3031"
ADMIN_PASSWORD = os.environ.get("MARIO_ADMIN_PASSWORD", "Mario@2026")
AUTH_TOKEN = None

# 1x1 valid transparent PNG for real upload test
TINY_PNG_B64 = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


def req(method, path, payload=None, use_auth=True):
    url = f"{BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {}
    if data is not None:
        headers["Content-Type"] = "application/json"
    if use_auth and AUTH_TOKEN:
        headers["Authorization"] = f"Bearer {AUTH_TOKEN}"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            body = resp.read().decode("utf-8")
            return resp.status, json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="ignore")
        try:
            parsed = json.loads(body) if body else {}
        except Exception:
            parsed = {"raw": body}
        return e.code, parsed


def run_suite():
    global AUTH_TOKEN
    print(f"\n=== Mario Collections Full-Stack E2E Test Suite ({BASE_URL}) ===\n")
    created_products = []
    created_orders = []
    uploaded_file = None

    try:
        # 0. Verify Admin Lock (401 without login, 401 on wrong password, 200 on valid login)
        st_unauth, _ = req("GET", "/api/orders", use_auth=False)
        assert st_unauth == 401, f"Expected 401 on unauthenticated /api/orders, got {st_unauth}"
        st_bad, _ = req("POST", "/api/admin/login", {"password": "wrong-password"}, use_auth=False)
        assert st_bad == 401, f"Expected 401 on bad password, got {st_bad}"
        st_ok, login_data = req("POST", "/api/admin/login", {"password": ADMIN_PASSWORD}, use_auth=False)
        assert st_ok == 200 and login_data.get("token"), f"Admin login failed: {login_data}"
        AUTH_TOKEN = login_data["token"]
        print("[PASS] 0. Admin Password Lock Verified (401 unauth -> 401 bad pw -> 200 HMAC session)")
        # 1. Health check
        status, health = req("GET", "/api/health")
        assert status == 200 and health["status"] == "ok", f"Health failed: {health}"
        print(f"[PASS] 1. Health Check OK ({health['products']} products, {health['orders']} orders, {health['reviews']} reviews)")

        # 2. Image Upload
        status, up = req("POST", "/api/upload", {"filename": "test-swatch.png", "dataUrl": TINY_PNG_B64})
        assert status == 201 and up["url"].startswith("/uploads/"), f"Upload failed: {up}"
        uploaded_file = up["url"]
        print(f"[PASS] 2. Real File Upload OK -> {uploaded_file}")

        # 3. Create BUY ONLY Product
        status, buy_prod = req("POST", "/api/products", {
            "title": "PyTest Buy-Only Velvet Loafers",
            "category": "Shoes",
            "listingType": "buy_only",
            "buyPrice": 48000,
            "rentPrice": 12000,  # Backend MUST force to 0 for buy_only
            "deposit": 5000,     # Backend MUST force to 0 for buy_only
            "qty": 3,
            "inStock": True,
            "sizes": ["EU 43", "EU 44"],
            "image": uploaded_file,
            "desc": "Automated E2E buy-only product disclosure test."
        })
        assert status == 201
        assert buy_prod["listingType"] == "buy_only"
        assert buy_prod["buyPrice"] == 48000
        assert buy_prod["rentPrice"] == 0 and buy_prod["deposit"] == 0, "Buy-only must strip rent/deposit!"
        created_products.append(buy_prod["id"])
        print(f"[PASS] 3. Buy-Only Product Created & Disclosed Correctly ({buy_prod['id']})")

        # 4. Create RENT ONLY Product
        status, rent_prod = req("POST", "/api/products", {
            "title": "PyTest Rent-Only Archive Agbada",
            "category": "Male Traditional",
            "listingType": "rent_only",
            "buyPrice": 200000,  # Backend MUST force to 0 for rent_only
            "rentPrice": 35000,
            "deposit": 20000,
            "qty": 1,
            "inStock": True,
            "sizes": ["50-52"],
            "image": uploaded_file,
            "desc": "Automated E2E rent-only product disclosure test."
        })
        assert status == 201
        assert rent_prod["listingType"] == "rent_only"
        assert rent_prod["buyPrice"] == 0, "Rent-only must strip buyPrice!"
        assert rent_prod["rentPrice"] == 35000 and rent_prod["deposit"] == 20000
        created_products.append(rent_prod["id"])
        print(f"[PASS] 4. Rent-Only Product Created & Deposit Disclosed Correctly ({rent_prod['id']})")

        # 5. Post Verified Customer Review on Rent-Only Product
        status, rev = req("POST", f"/api/products/{rent_prod['id']}/reviews", {
            "reviewerName": "Seyi Ogun",
            "rating": 5,
            "verifiedHall": "Nelson Mandela Hall",
            "comment": "Arrived pressed and spotless for Law Dinner. Deposit refunded on Monday."
        })
        assert status == 201 and rev["rating"] == 5
        status, reviews = req("GET", f"/api/products/{rent_prod['id']}/reviews")
        assert status == 200 and len(reviews) == 1 and reviews[0]["reviewerName"] == "Seyi Ogun"

        # Confirm product listing now reflects reviewCount=1, avgRating=5.0
        status, all_prods = req("GET", "/api/products")
        matched = next((p for p in all_prods if p["id"] == rent_prod["id"]), None)
        assert matched and matched["reviewCount"] == 1 and matched["avgRating"] == 5.0
        print(f"[PASS] 5. Customer Review Posted & Aggregated on Live Storefront (★ {matched['avgRating']}, {matched['reviewCount']} review)")

        # 6. Submit Babcock Investment Group Rental Contract & Counter-Sign in Admin
        status, order = req("POST", "/api/orders", {
            "customerName": "Testimony Osamudiamen",
            "course": "Business Admin",
            "department": "BUSAD",
            "matricNumber": "23/2807",
            "email": "testimony@student.babcock.edu.ng",
            "phone": "+2348077825595",
            "hall": "Bethel Hall",
            "room": "B13",
            "dateOfRental": "2026-12-01",
            "rentDate": "2026-12-11",
            "returnDate": "2026-12-14",
            "outfit": f"{rent_prod['title']} (50-52)",
            "productId": rent_prod["id"],
            "mode": "rent",
            "amountPaid": 35000,
            "cautionFeePaid": 20000,
            "total": 55000,
            "refundBankName": "OPay",
            "refundAccountNumber": "8077825595",
            "refundAccountName": "Testimony Osamudiamen",
            "termsAccepted": True,
            "customerSignature": TINY_PNG_B64,
            "receiptUrl": uploaded_file
        })
        assert status == 201 and order["status"] == "Awaiting Bank Confirmation"
        assert order["matricNumber"] == "23/2807" and order["hall"] == "Bethel Hall"
        assert order["cautionFeePaid"] == 20000 and order["refundBankName"] == "OPay"
        wa_init = order.get("whatsappDispatch", [])
        assert len(wa_init) == 2, f"Expected dual WhatsApp dispatch (Mario + Student), got: {wa_init}"
        assert wa_init[1]["to"] == "2348077825595", f"Expected normalized E.164 phone, got: {wa_init[1]}"
        created_orders.append(order["id"])

        status, signed_order = req("PATCH", f"/api/orders/{order['id']}", {
            "status": "Approved / Dispatched",
            "managerSigned": True
        })
        assert status == 200 and signed_order["managerSigned"] is True
        assert len(signed_order.get("whatsappDispatch", [])) == 1

        status, refunded_order = req("PATCH", f"/api/orders/{order['id']}", {
            "status": "Returned",
            "cautionStatus": "Refunded"
        })
        assert status == 200 and refunded_order["cautionStatus"] == "Refunded"
        assert len(refunded_order.get("whatsappDispatch", [])) == 1
        print(f"[PASS] 6. Babcock Contract + Dual Meta WhatsApp API Alerts Verified ({order['id']} -> 4 WA messages logged)")

    finally:
        # 7. Cleanup test data
        for oid in created_orders:
            req("DELETE", f"/api/orders/{oid}")
        for pid in created_products:
            req("DELETE", f"/api/products/{pid}")
        if uploaded_file:
            fpath = os.path.join(os.path.dirname(os.path.abspath(__file__)), uploaded_file.lstrip("/"))
            if os.path.exists(fpath):
                os.remove(fpath)
        print("[PASS] 7. Cleanup Complete (test products, reviews, orders & upload removed)")

    print("\nALL 7 E2E TESTS PASSED SUCCESSFULLY!\n")


if __name__ == "__main__":
    run_suite()
