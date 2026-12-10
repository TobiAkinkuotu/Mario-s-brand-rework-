#!/usr/bin/env python3
"""
Mario Collections — Persistent SQLite + File Upload REST Backend & Static Server
Supports Products (with Buy Only / Rent Only / Buy & Rent disclosure), Reviews,
Babcock Orders, and File Uploads. Runs on port 3031.
"""

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import re
import sqlite3
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import datetime, timezone
from http.cookies import SimpleCookie
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ADMIN_PASSWORD = os.environ.get("MARIO_ADMIN_PASSWORD", "Mario@2026")
SESSION_SECRET = os.environ.get("MARIO_SESSION_SECRET", f"mario-collections-hmac-{ADMIN_PASSWORD}").encode("utf-8")
SESSION_COOKIE_NAME = "mario_admin_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days


def create_admin_token():
    exp = str(int(time.time()) + SESSION_TTL_SECONDS)
    sig = hmac.new(SESSION_SECRET, exp.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{exp}.{sig}"


def verify_admin_token(token):
    if not token or "." not in token:
        return False
    exp_str, sig = token.split(".", 1)
    if not exp_str.isdigit() or int(exp_str) < int(time.time()):
        return False
    expected = hmac.new(SESSION_SECRET, exp_str.encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("MARIO_DB_PATH", os.path.join(BASE_DIR, "mario_collections.db"))
UPLOADS_DIR = os.path.join(BASE_DIR, "uploads")
PORT = int(os.environ.get("PORT", "3031"))

if not os.environ.get("VERCEL"):
    os.makedirs(UPLOADS_DIR, exist_ok=True)

SEED_PRODUCTS = [
    {
        "id": "mc-152",
        "title": "Red Plain Suit and Trouser",
        "category": "Suits",
        "listing_type": "both",
        "buy_price": 65000,
        "rent_price": 16000,
        "deposit": 20000,
        "qty": 4,
        "in_stock": 1,
        "sizes": ["48-50", "50-52", "52-54"],
        "image": "assets/red-suit-shop.jpg",
        "description": "Single-breasted bespoke red two-piece suit with structured shoulders and tailored trouser drape."
    },
    {
        "id": "mc-168",
        "title": "Lilac Corseted Laced Gown",
        "category": "Gowns",
        "listing_type": "both",
        "buy_price": 110000,
        "rent_price": 30000,
        "deposit": 20000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["UK 8", "UK 10", "UK 12"],
        "image": "assets/lilac-corseted-gown.jpg",
        "description": "Structured lilac corseted lace dinner gown with hand-beaded bodice for Babcock Law Dinner and Hall Week."
    },
    {
        "id": "mc-151",
        "title": "Black Patterned Half Shoes",
        "category": "Shoes",
        "listing_type": "both",
        "buy_price": 23000,
        "rent_price": 5000,
        "deposit": 5000,
        "qty": 5,
        "in_stock": 1,
        "sizes": ["EU 42", "EU 43", "EU 44", "EU 45"],
        "image": "assets/black-half-shoes.jpg",
        "description": "Textured black leather half-shoe mules crafted to pair effortlessly with Agbadas and Senator kaftans."
    },
    {
        "id": "mc-231",
        "title": "Orange-Brown Agbada and Senator Trad",
        "category": "Male Traditional",
        "listing_type": "both",
        "buy_price": 85000,
        "rent_price": 20000,
        "deposit": 15000,
        "qty": 3,
        "in_stock": 1,
        "sizes": ["50-52", "52-54", "XL"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163908/mariocollections/products/mario_231_PHOTO-2026-09-14-14-05-38.jpg",
        "description": "3-piece embroidered Agbada and Senator set tailored for Babcock banquets, weddings, and ceremonial outings."
    },
    {
        "id": "mc-219",
        "title": "Shiny Black High Soled Squared Laced Corporate Shoe",
        "category": "Shoes",
        "listing_type": "buy_only",
        "buy_price": 67000,
        "rent_price": 0,
        "deposit": 0,
        "qty": 3,
        "in_stock": 1,
        "sizes": ["EU 42", "EU 43", "EU 44"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163868/mariocollections/products/mario_219_PHOTO-2026-09-14-12-00-19%202.jpg",
        "description": "Polished patent-finish square-toe formal oxford shoe with elevated sole. Available for outright purchase only."
    },
    {
        "id": "mc-217",
        "title": "Black Plain Palm Slippers",
        "category": "Shoes",
        "listing_type": "buy_only",
        "buy_price": 20000,
        "rent_price": 0,
        "deposit": 0,
        "qty": 6,
        "in_stock": 1,
        "sizes": ["EU 41", "EU 42", "EU 43", "EU 44"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163860/mariocollections/products/mario_217_PHOTO-2026-09-14-11-56-00.jpg",
        "description": "Minimalist handcrafted black leather palm slippers for traditional native wear. Outright purchase only."
    },
    {
        "id": "mc-205",
        "title": "Light Carton Coloured Blazer",
        "category": "Suits",
        "listing_type": "both",
        "buy_price": 55000,
        "rent_price": 14000,
        "deposit": 10000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["48-50", "50-52"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163812/mariocollections/products/mario_205_PHOTO-2026-09-14-11-06-42.jpg",
        "description": "Warm sand-toned tailored blazer ideal for cocktail events, presentations, and semi-formal dinners."
    },
    {
        "id": "mc-211",
        "title": "Black Threaded Trad Slippers",
        "category": "Shoes",
        "listing_type": "both",
        "buy_price": 26000,
        "rent_price": 8000,
        "deposit": 5000,
        "qty": 4,
        "in_stock": 1,
        "sizes": ["EU 42", "EU 43", "EU 44", "EU 45"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163830/mariocollections/products/mario_211_PHOTO-2026-09-14-11-31-30%202.jpg",
        "description": "Braided-thread artisan leather slippers designed for Agbadas and cultural events."
    },
    {
        "id": "mc-235",
        "title": "Sky Blue Long Wedding-Like Dinner Gown",
        "category": "Gowns",
        "listing_type": "rent_only",
        "buy_price": 0,
        "rent_price": 60000,
        "deposit": 30000,
        "qty": 1,
        "in_stock": 1,
        "sizes": ["UK 10", "UK 12"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163921/mariocollections/products/mario_235_PHOTO-2026-09-14-14-27-48.jpg",
        "description": "Exclusive archive floor-sweeping sky blue dinner gown. Available for Babcock event rental only."
    },
    {
        "id": "mc-185",
        "title": "Black Short Staff",
        "category": "Accessories",
        "listing_type": "both",
        "buy_price": 45000,
        "rent_price": 10000,
        "deposit": 10000,
        "qty": 3,
        "in_stock": 1,
        "sizes": ["One Size"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1789040511/mariocollections/products/mario_185_PHOTO-2026-09-09-07-28-06.jpg",
        "description": "Hand-carved ceremonial short staff with polished metallic finish. One Size accessory."
    },
    {
        "id": "mc-186",
        "title": "Black Long Staff",
        "category": "Accessories",
        "listing_type": "both",
        "buy_price": 100000,
        "rent_price": 20000,
        "deposit": 15000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["One Size"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1789040517/mariocollections/products/mario_186_PHOTO-2026-09-09-07-30-03.jpg",
        "description": "Full-length royal ceremonial walking staff for traditional chieftaincy and cultural outfits. One Size."
    },
    {
        "id": "mc-201",
        "title": "Light Brown 3-Piece Suit, Waistcoat and Trouser",
        "category": "Suits",
        "listing_type": "both",
        "buy_price": 125000,
        "rent_price": 28000,
        "deposit": 20000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["50-52", "52-54"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790164684/mariocollections/products/mario_201_PHOTO-2026-09-14-10-45-17.jpg",
        "description": "Complete 3-piece light brown wool-blend suit including tailored waistcoat and tapered trousers."
    },
    {
        "id": "mc-200",
        "title": "Lilac Cropped Double Breasted Suit and Baggy Black Trouser",
        "category": "Suits",
        "listing_type": "both",
        "buy_price": 80000,
        "rent_price": 20000,
        "deposit": 15000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["48-50", "50-52"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790164682/mariocollections/products/mario_200_PHOTO-2026-09-14-05-59-04.jpg",
        "description": "Editorial cropped double-breasted lilac jacket paired with relaxed drape black pleated trousers."
    },
    {
        "id": "mc-198",
        "title": "Dark Grey Striped Double Breasted Suit and Trouser",
        "category": "Suits",
        "listing_type": "both",
        "buy_price": 130000,
        "rent_price": 35000,
        "deposit": 20000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["50-52", "52-54"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790164675/mariocollections/products/mario_198_PHOTO-2026-09-13-23-06-30.jpg",
        "description": "Sharp charcoal pinstripe double-breasted peak-lapel suit cut for commanding executive presence."
    },
    {
        "id": "mc-192",
        "title": "Blue Dotted 2-Piece Suit and Trouser/Skirt",
        "category": "Suits",
        "listing_type": "both",
        "buy_price": 85000,
        "rent_price": 23000,
        "deposit": 15000,
        "qty": 3,
        "in_stock": 1,
        "sizes": ["UK 10", "UK 12", "50-52"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1790163795/mariocollections/products/mario_192_PHOTO-2026-09-13-21-54-30.jpg",
        "description": "Contemporary blue micro-dotted 2-piece suit available with tailored trouser or matching skirt."
    },
    {
        "id": "mc-178",
        "title": "Dark Red Aso-Oke Pleated Short Sleeved Top & Striped Pants",
        "category": "Male Traditional",
        "listing_type": "both",
        "buy_price": 105000,
        "rent_price": 29000,
        "deposit": 20000,
        "qty": 2,
        "in_stock": 1,
        "sizes": ["50-52", "52-54"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1789040507/mariocollections/products/mario_178_PHOTO-2026-09-09-07-07-30%202.jpg",
        "description": "Hand-woven dark red Aso-Oke pleated top paired with red-and-black striped heritage trousers."
    },
    {
        "id": "mc-133",
        "title": "Red Edo Headbead",
        "category": "Accessories",
        "listing_type": "both",
        "buy_price": 13000,
        "rent_price": 3500,
        "deposit": 5000,
        "qty": 6,
        "in_stock": 1,
        "sizes": ["One Size"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1789040483/mariocollections/products/mario_133_PHOTO-2026-09-08-11-12-06.jpg",
        "description": "Authentic red Edo coral headbead centerpiece for traditional cultural celebrations."
    },
    {
        "id": "mc-128",
        "title": "Black Walking Stick",
        "category": "Accessories",
        "listing_type": "buy_only",
        "buy_price": 12000,
        "rent_price": 0,
        "deposit": 0,
        "qty": 5,
        "in_stock": 1,
        "sizes": ["One Size"],
        "image": "https://res.cloudinary.com/j2jfimpc/image/upload/v1789040480/mariocollections/products/mario_128_PHOTO-2026-09-08-10-25-15.jpg",
        "description": "Classic glossy black ceremonial walking stick. One Size, outright purchase only."
    }
]

SEED_REVIEWS = [
    {
        "id": "rev-1",
        "product_id": "mc-152",
        "reviewer_name": "Tunde A.",
        "rating": 5,
        "comment": "Wore this red suit for Law Dinner. Clean shoulder drape, arrived steamed at Nelson Mandela Hall on Thursday evening.",
        "verified_hall": "Nelson Mandela Hall"
    },
    {
        "id": "rev-2",
        "product_id": "mc-168",
        "reviewer_name": "Chisom O.",
        "rating": 5,
        "comment": "The corset fit like it was sewn for me. Security deposit was refunded Monday morning right after return.",
        "verified_hall": "Queen Esther Hall"
    },
    {
        "id": "rev-3",
        "product_id": "mc-231",
        "reviewer_name": "Femi B.",
        "rating": 5,
        "comment": "Heavy embroidery and crisp trousers. Easily the best dressed at our hall banquet.",
        "verified_hall": "Platinum Hall"
    }
]

SEED_ORDERS = [
    {
        "id": "MC-BU-4821",
        "customer_name": "Tunde Adeleke",
        "email": "tunde.adeleke@student.babcock.edu.ng",
        "phone": "+2348034419820",
        "hall": "Nelson Mandela Hall",
        "room": "B214",
        "rent_date": "2026-12-04",
        "return_date": "2026-12-06",
        "outfit": "Red Plain Suit and Trouser (50-52)",
        "product_id": "mc-152",
        "mode": "rent",
        "total": 36000,
        "status": "Awaiting Bank Confirmation",
        "receipt_url": "",
        "bank_ref": "OPay Transfer Ref: 261130009812"
    },
    {
        "id": "MC-BU-4819",
        "customer_name": "Chisom Okafor",
        "email": "chisom.o@student.babcock.edu.ng",
        "phone": "+2348129045511",
        "hall": "Queen Esther Hall",
        "room": "A108",
        "rent_date": "2026-12-04",
        "return_date": "2026-12-06",
        "outfit": "Lilac Corseted Laced Gown (UK 10)",
        "product_id": "mc-168",
        "mode": "rent",
        "total": 50000,
        "status": "Approved / Dispatched",
        "receipt_url": "",
        "bank_ref": "GTBank Transfer Ref: GTB-9948102"
    }
]


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            category TEXT NOT NULL,
            listing_type TEXT NOT NULL DEFAULT 'both',
            buy_price INTEGER NOT NULL DEFAULT 0,
            rent_price INTEGER NOT NULL DEFAULT 0,
            deposit INTEGER NOT NULL DEFAULT 0,
            qty INTEGER NOT NULL DEFAULT 1,
            in_stock INTEGER NOT NULL DEFAULT 1,
            sizes TEXT NOT NULL DEFAULT '[]',
            image TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)

    # Migrate existing DB if listing_type column is missing
    cols = [r[1] for r in cur.execute("PRAGMA table_info(products)").fetchall()]
    if "listing_type" not in cols:
        cur.execute("ALTER TABLE products ADD COLUMN listing_type TEXT NOT NULL DEFAULT 'both'")
        # Update known buy_only / rent_only seeded items
        cur.execute("UPDATE products SET listing_type = 'buy_only', rent_price = 0, deposit = 0 WHERE id IN ('mc-219', 'mc-217', 'mc-128')")
        cur.execute("UPDATE products SET listing_type = 'rent_only', buy_price = 0 WHERE id = 'mc-235'")

    cur.execute("""
        CREATE TABLE IF NOT EXISTS reviews (
            id TEXT PRIMARY KEY,
            product_id TEXT NOT NULL,
            reviewer_name TEXT NOT NULL,
            rating INTEGER NOT NULL DEFAULT 5,
            comment TEXT NOT NULL,
            verified_hall TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS orders (
            id TEXT PRIMARY KEY,
            customer_name TEXT NOT NULL,
            email TEXT NOT NULL DEFAULT '',
            phone TEXT NOT NULL,
            course TEXT NOT NULL DEFAULT '',
            department TEXT NOT NULL DEFAULT '',
            matric_number TEXT NOT NULL DEFAULT '',
            hall TEXT NOT NULL,
            room TEXT NOT NULL,
            date_of_rental TEXT NOT NULL DEFAULT '',
            rent_date TEXT NOT NULL,
            return_date TEXT NOT NULL,
            outfit TEXT NOT NULL,
            product_id TEXT DEFAULT '',
            mode TEXT NOT NULL DEFAULT 'rent',
            amount_paid INTEGER NOT NULL DEFAULT 0,
            caution_fee_paid INTEGER NOT NULL DEFAULT 0,
            total INTEGER NOT NULL DEFAULT 0,
            refund_bank_name TEXT NOT NULL DEFAULT '',
            refund_account_number TEXT NOT NULL DEFAULT '',
            refund_account_name TEXT NOT NULL DEFAULT '',
            terms_accepted INTEGER NOT NULL DEFAULT 1,
            customer_signature TEXT NOT NULL DEFAULT '',
            manager_signed INTEGER NOT NULL DEFAULT 0,
            manager_signed_at TEXT NOT NULL DEFAULT '',
            caution_status TEXT NOT NULL DEFAULT 'Held',
            status TEXT NOT NULL DEFAULT 'Awaiting Bank Confirmation',
            receipt_url TEXT NOT NULL DEFAULT '',
            student_id_url TEXT NOT NULL DEFAULT '',
            bank_ref TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)

    # Migrate existing orders table cleanly if new contract columns are missing
    order_cols = [r[1] for r in cur.execute("PRAGMA table_info(orders)").fetchall()]
    new_order_cols = [
        ("course", "TEXT NOT NULL DEFAULT ''"),
        ("department", "TEXT NOT NULL DEFAULT ''"),
        ("matric_number", "TEXT NOT NULL DEFAULT ''"),
        ("date_of_rental", "TEXT NOT NULL DEFAULT ''"),
        ("amount_paid", "INTEGER NOT NULL DEFAULT 0"),
        ("caution_fee_paid", "INTEGER NOT NULL DEFAULT 0"),
        ("refund_bank_name", "TEXT NOT NULL DEFAULT ''"),
        ("refund_account_number", "TEXT NOT NULL DEFAULT ''"),
        ("refund_account_name", "TEXT NOT NULL DEFAULT ''"),
        ("terms_accepted", "INTEGER NOT NULL DEFAULT 1"),
        ("customer_signature", "TEXT NOT NULL DEFAULT ''"),
        ("manager_signed", "INTEGER NOT NULL DEFAULT 0"),
        ("manager_signed_at", "TEXT NOT NULL DEFAULT ''"),
        ("caution_status", "TEXT NOT NULL DEFAULT 'Held'"),
        ("student_id_url", "TEXT NOT NULL DEFAULT ''"),
    ]
    for col_name, col_def in new_order_cols:
        if col_name not in order_cols:
            cur.execute(f"ALTER TABLE orders ADD COLUMN {col_name} {col_def}")

    cur.execute("""
        CREATE TABLE IF NOT EXISTS whatsapp_logs (
            id TEXT PRIMARY KEY,
            order_id TEXT NOT NULL DEFAULT '',
            recipient_role TEXT NOT NULL,
            recipient_phone TEXT NOT NULL,
            message_body TEXT NOT NULL,
            delivery_status TEXT NOT NULL,
            meta_response TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS store_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
    """)

    default_settings = {
        "bankName": "Access Bank",
        "bankAccountNumber": "1426460511",
        "bankAccountName": "Mario Collections",
        "whatsappNumber": "2349169092924",
        "pickupAddress": "Babcock University Campus, Ilishan-Remo, Ogun State",
        "pickupHours": "Mon – Fri: 9:00 AM – 6:00 PM • Sun: 12:00 PM – 5:00 PM",
        "instagramHandle": "@mariocollections.ng",
    }
    for k, v in default_settings.items():
        cur.execute("INSERT OR IGNORE INTO store_settings (key, value) VALUES (?, ?)", (k, v))

    now = datetime.now(timezone.utc).isoformat()
    if cur.execute("SELECT COUNT(*) FROM products").fetchone()[0] == 0:
        for p in SEED_PRODUCTS:
            cur.execute("""
                INSERT INTO products (id, title, category, listing_type, buy_price, rent_price, deposit, qty, in_stock, sizes, image, description, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                p["id"], p["title"], p["category"], p["listing_type"],
                p["buy_price"], p["rent_price"], p["deposit"], p["qty"],
                p["in_stock"], json.dumps(p["sizes"]), p["image"], p["description"], now
            ))

    if cur.execute("SELECT COUNT(*) FROM reviews").fetchone()[0] == 0:
        for r in SEED_REVIEWS:
            cur.execute("""
                INSERT INTO reviews (id, product_id, reviewer_name, rating, comment, verified_hall, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (r["id"], r["product_id"], r["reviewer_name"], r["rating"], r["comment"], r["verified_hall"], now))

    if cur.execute("SELECT COUNT(*) FROM orders").fetchone()[0] == 0:
        for o in SEED_ORDERS:
            cur.execute("""
                INSERT INTO orders (id, customer_name, email, phone, hall, room, rent_date, return_date, outfit, product_id, mode, total, status, receipt_url, bank_ref, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                o["id"], o["customer_name"], o["email"], o["phone"], o["hall"],
                o["room"], o["rent_date"], o["return_date"], o["outfit"],
                o["product_id"], o["mode"], o["total"], o["status"],
                o["receipt_url"], o["bank_ref"], now
            ))

    conn.commit()
    conn.close()


def serialize_product(row, review_stats=None):
    stats = (review_stats or {}).get(row["id"], {"count": 0, "avg": 0})
    return {
        "id": row["id"],
        "title": row["title"],
        "category": row["category"],
        "listingType": row["listing_type"] or "both",
        "buyPrice": row["buy_price"],
        "rentPrice": row["rent_price"],
        "deposit": row["deposit"],
        "qty": row["qty"],
        "inStock": bool(row["in_stock"]),
        "sizes": json.loads(row["sizes"] or "[]"),
        "image": row["image"],
        "desc": row["description"],
        "reviewCount": stats["count"],
        "avgRating": stats["avg"],
        "createdAt": row["created_at"],
    }


def serialize_review(row):
    return {
        "id": row["id"],
        "productId": row["product_id"],
        "reviewerName": row["reviewer_name"],
        "rating": row["rating"],
        "comment": row["comment"],
        "verifiedHall": row["verified_hall"],
        "createdAt": row["created_at"],
    }


def serialize_order(row):
    d = dict(row)
    return {
        "id": d["id"],
        "customerName": d["customer_name"],
        "email": d.get("email", ""),
        "phone": d["phone"],
        "course": d.get("course", ""),
        "department": d.get("department", ""),
        "matricNumber": d.get("matric_number", ""),
        "hall": d["hall"],
        "room": d["room"],
        "dateOfRental": d.get("date_of_rental", ""),
        "rentDate": d["rent_date"],
        "returnDate": d["return_date"],
        "outfit": d["outfit"],
        "productId": d.get("product_id", ""),
        "mode": d["mode"],
        "amountPaid": d.get("amount_paid", 0),
        "cautionFeePaid": d.get("caution_fee_paid", 0),
        "total": d["total"],
        "refundBankName": d.get("refund_bank_name", ""),
        "refundAccountNumber": d.get("refund_account_number", ""),
        "refundAccountName": d.get("refund_account_name", ""),
        "termsAccepted": bool(d.get("terms_accepted", 1)),
        "customerSignature": d.get("customer_signature", ""),
        "managerSigned": bool(d.get("manager_signed", 0)),
        "managerSignedAt": d.get("manager_signed_at", ""),
        "cautionStatus": d.get("caution_status", "Held"),
        "status": d["status"],
        "receiptUrl": d.get("receipt_url", ""),
        "studentIdUrl": d.get("student_id_url", ""),
        "bankRef": d.get("bank_ref", ""),
        "createdAt": d["created_at"],
    }


def fetch_review_stats(conn):
    rows = conn.execute("SELECT product_id, COUNT(*) as cnt, AVG(rating) as avg_r FROM reviews GROUP BY product_id").fetchall()
    return {r["product_id"]: {"count": r["cnt"], "avg": round(r["avg_r"] or 0, 1)} for r in rows}


def get_store_settings(conn):
    rows = conn.execute("SELECT key, value FROM store_settings").fetchall()
    return {r["key"]: r["value"] for r in rows}


def dates_overlap(start_a, end_a, start_b, end_b):
    if not (start_a and end_a and start_b and end_b):
        return False
    return start_a <= end_b and start_b <= end_a


def normalize_ng_phone(raw_phone):
    """Normalize Nigerian/international phone numbers to pure E.164 digits for Meta Cloud API."""
    digits = re.sub(r"\D+", "", str(raw_phone or ""))
    if not digits:
        return ""
    if digits.startswith("0") and len(digits) == 11:
        return "234" + digits[1:]
    if len(digits) == 10 and digits[0] in ("7", "8", "9"):
        return "234" + digits
    return digits


def get_whatsapp_config():
    token = os.environ.get("WHATSAPP_TOKEN", "").strip()
    phone_id = os.environ.get("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    mario_phone = normalize_ng_phone(os.environ.get("MARIO_WHATSAPP_NUMBER", "2348000000000"))
    api_ver = os.environ.get("WHATSAPP_API_VERSION", "v21.0").strip()
    return {
        "configured": bool(token and phone_id),
        "token": token,
        "phoneNumberId": phone_id,
        "marioPhone": mario_phone,
        "apiVersion": api_ver,
    }


def serialize_wa_log(row):
    return {
        "id": row["id"],
        "orderId": row["order_id"],
        "recipientRole": row["recipient_role"],
        "recipientPhone": row["recipient_phone"],
        "messageBody": row["message_body"],
        "deliveryStatus": row["delivery_status"],
        "metaResponse": row["meta_response"],
        "createdAt": row["created_at"],
    }


def send_meta_whatsapp(conn, order_id, recipient_role, raw_phone, message_body):
    """Send a message via Meta WhatsApp Cloud API (or log cleanly in Demo Mode if env vars are unset)."""
    cfg = get_whatsapp_config()
    to_phone = normalize_ng_phone(raw_phone)
    log_id = f"wa-{uuid.uuid4().hex[:8]}"
    now = datetime.now(timezone.utc).isoformat()
    delivery_status = "demo_logged"
    meta_response = "Meta env vars (WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID) not set yet — logged in Demo Mode."

    if cfg["configured"] and to_phone:
        url = f"https://graph.facebook.com/{cfg['apiVersion']}/{cfg['phoneNumberId']}/messages"
        req_body = json.dumps({
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": to_phone,
            "type": "text",
            "text": {"preview_url": False, "body": message_body}
        }).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=req_body,
            headers={
                "Authorization": f"Bearer {cfg['token']}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                resp_text = resp.read().decode("utf-8")
                delivery_status = "sent_via_meta"
                meta_response = resp_text[:400]
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            delivery_status = f"meta_error_{e.code}"
            meta_response = err_body[:400]
        except Exception as exc:
            delivery_status = "network_error"
            meta_response = str(exc)[:400]

    conn.execute("""
        INSERT INTO whatsapp_logs (id, order_id, recipient_role, recipient_phone, message_body, delivery_status, meta_response, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (log_id, order_id, recipient_role, to_phone or raw_phone, message_body, delivery_status, meta_response, now))
    return {"id": log_id, "role": recipient_role, "to": to_phone, "status": delivery_status}


class MarioAPIHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def send_json(self, data, status=200, extra_headers=None):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def is_admin_authenticated(self):
        auth_header = self.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            if verify_admin_token(auth_header[7:].strip()):
                return True
        cookie_header = self.headers.get("Cookie", "")
        if cookie_header:
            c = SimpleCookie()
            c.load(cookie_header)
            if SESSION_COOKIE_NAME in c:
                if verify_admin_token(c[SESSION_COOKIE_NAME].value):
                    return True
        return False

    def require_admin(self):
        if not self.is_admin_authenticated():
            self.send_json({"error": "Unauthorized — Mario Admin login required"}, status=401)
            return False
        return True

    def read_json_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        if path == "/api/health":
            conn = get_db()
            p_count = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
            o_count = conn.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
            r_count = conn.execute("SELECT COUNT(*) FROM reviews").fetchone()[0]
            conn.close()
            return self.send_json({
                "status": "ok",
                "service": "mario-collections-backend",
                "products": p_count,
                "orders": o_count,
                "reviews": r_count,
                "timestamp": datetime.now(timezone.utc).isoformat()
            })

        if path == "/api/products":
            conn = get_db()
            sql = "SELECT * FROM products WHERE 1=1"
            params = []
            cat = qs.get("category", [None])[0]
            if cat and cat != "All Products":
                sql += " AND category = ?"
                params.append(cat)
            lt = qs.get("listingType", [None])[0]
            if lt and lt != "all":
                sql += " AND listing_type = ?"
                params.append(lt)
            search = qs.get("search", [None])[0]
            if search:
                sql += " AND (LOWER(title) LIKE ? OR LOWER(category) LIKE ? OR LOWER(description) LIKE ?)"
                like = f"%{search.lower()}%"
                params.extend([like, like, like])
            sql += " ORDER BY created_at DESC, rowid DESC"
            rows = conn.execute(sql, params).fetchall()
            stats = fetch_review_stats(conn)
            conn.close()
            return self.send_json([serialize_product(r, stats) for r in rows])

        if path == "/api/settings":
            conn = get_db()
            settings = get_store_settings(conn)
            conn.close()
            return self.send_json(settings)

        if path == "/api/orders/track":
            q = (qs.get("q", [""])[0] or "").strip()
            if not q or len(q) < 4:
                return self.send_json({"error": "Enter your Order ID, Matric Number, or Phone Number"}, status=400)
            conn = get_db()
            q_upper = q.upper()
            q_digits = re.sub(r"\D+", "", q)
            rows = conn.execute("SELECT * FROM orders ORDER BY created_at DESC, rowid DESC").fetchall()
            conn.close()
            matches = []
            for r in rows:
                o = serialize_order(r)
                p_digits = re.sub(r"\D+", "", o["phone"] or "")
                id_hit = o["id"].upper() == q_upper
                matric_hit = bool(o["matricNumber"]) and o["matricNumber"].upper() == q_upper
                phone_hit = len(q_digits) >= 7 and p_digits.endswith(q_digits[-10:])
                if id_hit or matric_hit or phone_hit:
                    matches.append({
                        "id": o["id"],
                        "customerName": o["customerName"],
                        "matricNumber": o["matricNumber"],
                        "hall": o["hall"],
                        "room": o["room"],
                        "outfit": o["outfit"],
                        "mode": o["mode"],
                        "rentDate": o["rentDate"],
                        "returnDate": o["returnDate"],
                        "amountPaid": o["amountPaid"],
                        "cautionFeePaid": o["cautionFeePaid"],
                        "total": o["total"],
                        "status": o["status"],
                        "managerSigned": o["managerSigned"],
                        "managerSignedAt": o["managerSignedAt"],
                        "cautionStatus": o["cautionStatus"],
                        "studentIdAttached": bool(o["studentIdUrl"]),
                        "createdAt": o["createdAt"],
                    })
            return self.send_json(matches)

        m_book = re.match(r"^/api/products/([^/]+)/bookings$", path)
        if m_book:
            prod_id = urllib.parse.unquote(m_book.group(1))
            conn = get_db()
            prod = conn.execute("SELECT id, qty, in_stock FROM products WHERE id = ?", (prod_id,)).fetchone()
            if not prod:
                conn.close()
                return self.send_json({"error": "Product not found"}, status=404)
            rows = conn.execute(
                "SELECT id, rent_date, return_date FROM orders WHERE product_id = ? AND mode = 'rent' AND status != 'Returned'",
                (prod_id,)
            ).fetchall()
            conn.close()
            return self.send_json({
                "productId": prod_id,
                "qty": prod["qty"],
                "inStock": bool(prod["in_stock"]),
                "bookings": [{"orderId": r["id"], "rentDate": r["rent_date"], "returnDate": r["return_date"]} for r in rows if r["rent_date"] and r["return_date"]],
            })

        if path == "/api/reviews":
            if not self.require_admin():
                return
            conn = get_db()
            rows = conn.execute("""
                SELECT r.*, p.title AS product_title
                FROM reviews r
                LEFT JOIN products p ON p.id = r.product_id
                ORDER BY r.created_at DESC, r.rowid DESC
            """).fetchall()
            conn.close()
            out = []
            for r in rows:
                d = serialize_review(r)
                d["productTitle"] = r["product_title"] or r["product_id"]
                out.append(d)
            return self.send_json(out)

        m_rev = re.match(r"^/api/products/([^/]+)/reviews$", path)
        if m_rev:
            prod_id = urllib.parse.unquote(m_rev.group(1))
            conn = get_db()
            rows = conn.execute("SELECT * FROM reviews WHERE product_id = ? ORDER BY created_at DESC, rowid DESC", (prod_id,)).fetchall()
            conn.close()
            return self.send_json([serialize_review(r) for r in rows])

        if path == "/api/admin/me":
            return self.send_json({"authenticated": self.is_admin_authenticated()})

        if path == "/api/whatsapp/status":
            if not self.require_admin():
                return
            cfg = get_whatsapp_config()
            return self.send_json({
                "provider": "meta_cloud_api",
                "configured": cfg["configured"],
                "apiVersion": cfg["apiVersion"],
                "marioPhone": cfg["marioPhone"],
                "requiredEnvVars": ["WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "MARIO_WHATSAPP_NUMBER"],
            })

        if path == "/api/whatsapp/logs":
            if not self.require_admin():
                return
            conn = get_db()
            rows = conn.execute("SELECT * FROM whatsapp_logs ORDER BY created_at DESC, rowid DESC LIMIT 50").fetchall()
            conn.close()
            return self.send_json([serialize_wa_log(r) for r in rows])

        if path == "/api/orders":
            if not self.require_admin():
                return
            conn = get_db()
            sql = "SELECT * FROM orders WHERE 1=1"
            params = []
            st = qs.get("status", [None])[0]
            if st and st != "all":
                sql += " AND status = ?"
                params.append(st)
            sql += " ORDER BY created_at DESC, rowid DESC"
            rows = conn.execute(sql, params).fetchall()
            conn.close()
            return self.send_json([serialize_order(r) for r in rows])

        if path in ("/", "/shop", "/shop.html"):
            self.path = "/index.html"
        elif path == "/admin":
            self.path = "/admin.html"

        return super().do_GET()

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            payload = self.read_json_body()
        except Exception as exc:
            return self.send_json({"error": f"Invalid JSON body: {exc}"}, status=400)

        if path == "/api/admin/login":
            pw = str(payload.get("password") or "")
            if not hmac.compare_digest(pw, ADMIN_PASSWORD):
                return self.send_json({"error": "Invalid admin password"}, status=401)
            token = create_admin_token()
            secure_flag = "; Secure" if os.environ.get("VERCEL") else ""
            cookie_val = f"{SESSION_COOKIE_NAME}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL_SECONDS}{secure_flag}"
            return self.send_json(
                {"ok": True, "token": token},
                status=200,
                extra_headers=[("Set-Cookie", cookie_val)],
            )

        if path == "/api/admin/logout":
            cookie_val = f"{SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
            return self.send_json(
                {"ok": True},
                status=200,
                extra_headers=[("Set-Cookie", cookie_val)],
            )

        if path == "/api/upload":
            data_url = payload.get("dataUrl", "")
            filename = payload.get("filename", "upload.jpg")
            match = re.match(r"^data:([^;]+);base64,(.+)$", data_url, re.DOTALL)
            if not match:
                return self.send_json({"error": "Invalid dataUrl"}, status=400)
            if os.environ.get("VERCEL"):
                return self.send_json({"url": data_url, "filename": filename}, status=201)
            mime, b64_data = match.groups()
            ext = mimetypes.guess_extension(mime) or os.path.splitext(filename)[1] or ".jpg"
            if ext == ".jpe":
                ext = ".jpg"
            safe_name = f"{uuid.uuid4().hex[:12]}{ext}"
            out_path = os.path.join(UPLOADS_DIR, safe_name)
            with open(out_path, "wb") as f:
                f.write(base64.b64decode(b64_data))
            return self.send_json({"url": f"/uploads/{safe_name}", "filename": safe_name}, status=201)

        if path == "/api/products":
            if not self.require_admin():
                return
            title = (payload.get("title") or "").strip()
            if not title:
                return self.send_json({"error": "Title is required"}, status=400)
            prod_id = payload.get("id") or f"mc-{uuid.uuid4().hex[:8]}"
            now = datetime.now(timezone.utc).isoformat()
            category = payload.get("category") or "Suits"
            listing_type = payload.get("listingType") or "both"
            if listing_type not in ("both", "buy_only", "rent_only"):
                listing_type = "both"

            buy_price = 0 if listing_type == "rent_only" else int(payload.get("buyPrice") or 0)
            rent_price = 0 if listing_type == "buy_only" else int(payload.get("rentPrice") or 0)
            deposit = 0 if listing_type == "buy_only" else int(payload.get("deposit") or 0)
            sizes = payload.get("sizes") or (["One Size"] if category in ("Accessories", "Fans") else ["50-52"])

            conn = get_db()
            conn.execute("""
                INSERT INTO products (id, title, category, listing_type, buy_price, rent_price, deposit, qty, in_stock, sizes, image, description, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                prod_id, title, category, listing_type, buy_price, rent_price, deposit,
                int(payload.get("qty") if payload.get("qty") is not None else 1),
                1 if payload.get("inStock", True) else 0,
                json.dumps(sizes),
                payload.get("image") or "assets/red-suit-shop.jpg",
                (payload.get("desc") or "").strip(),
                now,
            ))
            conn.commit()
            row = conn.execute("SELECT * FROM products WHERE id = ?", (prod_id,)).fetchone()
            stats = fetch_review_stats(conn)
            conn.close()
            return self.send_json(serialize_product(row, stats), status=201)

        m_rev = re.match(r"^/api/products/([^/]+)/reviews$", path)
        if m_rev:
            prod_id = urllib.parse.unquote(m_rev.group(1))
            reviewer = (payload.get("reviewerName") or "").strip()
            comment = (payload.get("comment") or "").strip()
            rating = max(1, min(5, int(payload.get("rating") or 5)))
            if not reviewer or not comment:
                return self.send_json({"error": "reviewerName and comment are required"}, status=400)
            rev_id = f"rev-{uuid.uuid4().hex[:8]}"
            now = datetime.now(timezone.utc).isoformat()
            conn = get_db()
            conn.execute("""
                INSERT INTO reviews (id, product_id, reviewer_name, rating, comment, verified_hall, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, (rev_id, prod_id, reviewer, rating, comment, (payload.get("verifiedHall") or "Babcock Student").strip(), now))
            conn.commit()
            row = conn.execute("SELECT * FROM reviews WHERE id = ?", (rev_id,)).fetchone()
            conn.close()
            return self.send_json(serialize_review(row), status=201)

        if path == "/api/orders":
            name = (payload.get("customerName") or "").strip()
            phone = (payload.get("phone") or "").strip()
            if not name or not phone:
                return self.send_json({"error": "customerName and phone are required"}, status=400)
            order_id = payload.get("id") or f"MC-BU-{uuid.uuid4().int % 9000 + 1000}"
            now = datetime.now(timezone.utc).isoformat()
            today_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")
            amount_paid = int(payload.get("amountPaid") or payload.get("total") or 0)
            caution_fee = int(payload.get("cautionFeePaid") or 0)
            total = int(payload.get("total") or (amount_paid + caution_fee))
            mode = payload.get("mode") or "rent"
            product_id = (payload.get("productId") or "").strip()
            rent_date = (payload.get("rentDate") or "").strip()
            return_date = (payload.get("returnDate") or "").strip()
            items_list = payload.get("items") or ([] if not product_id else [{"productId": product_id, "mode": mode}])

            conn = get_db()
            # Stock & Rental Date Conflict Check
            for it in items_list:
                pid = (it.get("productId") or "").strip()
                if not pid:
                    continue
                prow = conn.execute("SELECT id, title, qty, in_stock FROM products WHERE id = ?", (pid,)).fetchone()
                if not prow:
                    continue
                if not prow["in_stock"] or prow["qty"] <= 0:
                    conn.close()
                    return self.send_json({"error": f"{prow['title']} is currently Out of Stock."}, status=409)
                if (it.get("mode") or mode) == "rent" and rent_date and return_date:
                    active_rows = conn.execute(
                        "SELECT rent_date, return_date FROM orders WHERE product_id = ? AND mode = 'rent' AND status != 'Returned'",
                        (pid,)
                    ).fetchall()
                    overlaps = sum(1 for r in active_rows if dates_overlap(rent_date, return_date, r["rent_date"], r["return_date"]))
                    if overlaps >= max(1, prow["qty"]):
                        conn.close()
                        return self.send_json({"error": f"{prow['title']} is already booked for those rental dates ({rent_date} to {return_date}). Please pick different dates."}, status=409)

            conn.execute("""
                INSERT INTO orders (
                    id, customer_name, email, phone, course, department, matric_number,
                    hall, room, date_of_rental, rent_date, return_date, outfit, product_id,
                    mode, amount_paid, caution_fee_paid, total,
                    refund_bank_name, refund_account_number, refund_account_name,
                    terms_accepted, customer_signature, manager_signed, manager_signed_at,
                    caution_status, status, receipt_url, student_id_url, bank_ref, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                order_id, name, (payload.get("email") or "").strip(), phone,
                (payload.get("course") or "").strip(),
                (payload.get("department") or "").strip(),
                (payload.get("matricNumber") or "").strip(),
                (payload.get("hall") or "Bethel Hall").strip(),
                (payload.get("room") or "").strip(),
                (payload.get("dateOfRental") or today_str).strip(),
                rent_date,
                return_date,
                (payload.get("outfit") or "").strip(),
                product_id,
                mode,
                amount_paid,
                caution_fee,
                total,
                (payload.get("refundBankName") or "").strip(),
                (payload.get("refundAccountNumber") or "").strip(),
                (payload.get("refundAccountName") or "").strip(),
                1 if payload.get("termsAccepted", True) else 0,
                payload.get("customerSignature") or "",
                1 if payload.get("managerSigned") else 0,
                datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC") if payload.get("managerSigned") else "",
                "Held" if mode == "rent" else "N/A",
                payload.get("status") or "Awaiting Bank Confirmation",
                payload.get("receiptUrl") or "",
                payload.get("studentIdUrl") or "",
                payload.get("bankRef") or "Direct Bank Transfer",
                now,
            ))

            # Auto-decrement stock qty for booked product(s)
            for it in items_list:
                pid = (it.get("productId") or "").strip()
                if not pid:
                    continue
                prow = conn.execute("SELECT qty FROM products WHERE id = ?", (pid,)).fetchone()
                if prow:
                    new_qty = max(0, int(prow["qty"]) - 1)
                    conn.execute("UPDATE products SET qty = ?, in_stock = ? WHERE id = ?", (new_qty, 1 if new_qty > 0 else 0, pid))

            conn.commit()
            row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            order_obj = serialize_order(row)

            # Automatic Dual Meta WhatsApp Cloud API Dispatch: (1) Mario + (2) Student
            cfg = get_whatsapp_config()
            mario_msg = (
                f"🔔 NEW BABCOCK ORDER #{order_obj['id']} — MARIO COLLECTIONS\n"
                f"Student: {order_obj['customerName']} ({order_obj['matricNumber'] or 'N/A'})\n"
                f"Course/Dept: {order_obj['course'] or '—'} / {order_obj['department'] or '—'}\n"
                f"Hall: {order_obj['hall']}, Rm {order_obj['room']}\n"
                f"Outfit: {order_obj['outfit']}\n"
                f"Dates: {order_obj['rentDate']} -> Return {order_obj['returnDate']}\n"
                f"Paid: NGN {order_obj['amountPaid']:,} + Caution Fee NGN {order_obj['cautionFeePaid']:,}\n"
                f"Student ID Card: {'Attached' if order_obj.get('studentIdUrl') else 'Not attached'}\n"
                f"Open Admin to verify Student ID, bank transfer & counter-sign."
            )
            student_msg = (
                f"Hello {order_obj['customerName']}! We received your Mario Collections x Babcock Investment Group "
                f"order (#{order_obj['id']}) for {order_obj['outfit']}.\n"
                f"Amount Logged: NGN {order_obj['total']:,}\n"
                f"Mario is verifying your bank transfer and will send your counter-signed Official Receipt shortly."
            )
            wa_mario = send_meta_whatsapp(conn, order_id, "Mario (Admin)", cfg["marioPhone"], mario_msg)
            wa_student = send_meta_whatsapp(conn, order_id, "Student (Buyer)", order_obj["phone"], student_msg)
            conn.commit()
            conn.close()
            order_obj["whatsappDispatch"] = [wa_mario, wa_student]
            return self.send_json(order_obj, status=201)

        if path == "/api/whatsapp/test":
            if not self.require_admin():
                return
            to_phone = (payload.get("phone") or "").strip()
            msg = (payload.get("message") or "Test alert from Mario Collections x Meta WhatsApp Cloud API.").strip()
            if not to_phone:
                return self.send_json({"error": "phone is required"}, status=400)
            conn = get_db()
            res = send_meta_whatsapp(conn, "TEST", "Test Recipient", to_phone, msg)
            conn.commit()
            conn.close()
            return self.send_json(res, status=201)

        return self.send_json({"error": "Not found"}, status=404)

    def do_PATCH(self):
        if not self.require_admin():
            return
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        try:
            payload = self.read_json_body()
        except Exception as exc:
            return self.send_json({"error": f"Invalid JSON body: {exc}"}, status=400)

        if path == "/api/settings":
            allowed_keys = {
                "bankName", "bankAccountNumber", "bankAccountName",
                "whatsappNumber", "pickupAddress", "pickupHours", "instagramHandle"
            }
            conn = get_db()
            for k, v in payload.items():
                if k in allowed_keys:
                    conn.execute(
                        "INSERT INTO store_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                        (k, str(v or "").strip())
                    )
            conn.commit()
            settings = get_store_settings(conn)
            conn.close()
            return self.send_json(settings)

        if path.startswith("/api/products/"):
            prod_id = urllib.parse.unquote(path.split("/api/products/", 1)[1])
            conn = get_db()
            existing = conn.execute("SELECT * FROM products WHERE id = ?", (prod_id,)).fetchone()
            if not existing:
                conn.close()
                return self.send_json({"error": "Product not found"}, status=404)

            field_map = {
                "title": "title",
                "category": "category",
                "listingType": "listing_type",
                "buyPrice": "buy_price",
                "rentPrice": "rent_price",
                "deposit": "deposit",
                "qty": "qty",
                "inStock": "in_stock",
                "sizes": "sizes",
                "image": "image",
                "desc": "description",
            }
            updates, values = [], []
            for js_key, col in field_map.items():
                if js_key in payload:
                    val = payload[js_key]
                    if js_key == "inStock":
                        val = 1 if val else 0
                    elif js_key == "sizes":
                        val = json.dumps(val)
                    elif js_key in ("buyPrice", "rentPrice", "deposit", "qty"):
                        val = int(val)
                    updates.append(f"{col} = ?")
                    values.append(val)

            if updates:
                values.append(prod_id)
                conn.execute(f"UPDATE products SET {', '.join(updates)} WHERE id = ?", values)
                conn.commit()

            row = conn.execute("SELECT * FROM products WHERE id = ?", (prod_id,)).fetchone()
            stats = fetch_review_stats(conn)
            conn.close()
            return self.send_json(serialize_product(row, stats))

        if path.startswith("/api/orders/"):
            order_id = urllib.parse.unquote(path.split("/api/orders/", 1)[1])
            conn = get_db()
            prev_row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            if not prev_row:
                conn.close()
                return self.send_json({"error": "Order not found"}, status=404)
            prev_status = prev_row["status"]
            updates, values = [], []
            if "status" in payload:
                updates.append("status = ?")
                values.append(payload["status"])
            if "managerSigned" in payload:
                updates.append("manager_signed = ?")
                values.append(1 if payload["managerSigned"] else 0)
                if payload["managerSigned"]:
                    updates.append("manager_signed_at = ?")
                    values.append(datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"))
            if "cautionStatus" in payload:
                updates.append("caution_status = ?")
                values.append(payload["cautionStatus"])
            if updates:
                values.append(order_id)
                conn.execute(f"UPDATE orders SET {', '.join(updates)} WHERE id = ?", values)
                # Auto-restock rental item when transitioned to Returned
                if payload.get("status") == "Returned" and prev_status != "Returned" and prev_row["mode"] != "buy" and prev_row["product_id"]:
                    prow = conn.execute("SELECT qty FROM products WHERE id = ?", (prev_row["product_id"],)).fetchone()
                    if prow:
                        conn.execute("UPDATE products SET qty = ?, in_stock = 1 WHERE id = ?", (int(prow["qty"]) + 1, prev_row["product_id"]))
                conn.commit()
            row = conn.execute("SELECT * FROM orders WHERE id = ?", (order_id,)).fetchone()
            order_obj = serialize_order(row)
            wa_events = []

            if payload.get("managerSigned"):
                receipt_msg = (
                    f"✅ PAYMENT VERIFIED & COUNTER-SIGNED! Official Receipt #{order_obj['id']}\n"
                    f"Mario Collections x Babcock Investment Group\n"
                    f"Outfit: {order_obj['outfit']}\n"
                    f"Hall: {order_obj['hall']}, Rm {order_obj['room']}\n"
                    f"Date of Use: {order_obj['rentDate']} | Expected Return: {order_obj['returnDate']} (within 3 days).\n"
                    f"Caution Fee (NGN {order_obj['cautionFeePaid']:,}) will be refunded within 24hrs of return."
                )
                wa_events.append(send_meta_whatsapp(conn, order_id, "Student (Official Receipt)", order_obj["phone"], receipt_msg))

            if payload.get("cautionStatus") == "Refunded":
                refund_msg = (
                    f"💚 CAUTION FEE REFUNDED — Mario Collections (#{order_obj['id']})\n"
                    f"Hello {order_obj['customerName']}, your Caution Fee of NGN {order_obj['cautionFeePaid']:,} "
                    f"has been refunded to {order_obj['refundBankName'] or 'your bank'} ({order_obj['refundAccountNumber'] or 'on file'}). Thank you!"
                )
                wa_events.append(send_meta_whatsapp(conn, order_id, "Student (Caution Refund)", order_obj["phone"], refund_msg))
            elif payload.get("cautionStatus", "").startswith("Forfeited"):
                forfeit_msg = (
                    f"⚠️ CAUTION FEE NOTICE — Mario Collections (#{order_obj['id']})\n"
                    f"Hello {order_obj['customerName']}, per Terms #3/#4 of the Babcock Rental Agreement, "
                    f"your Caution Fee status has been marked: {order_obj['cautionStatus']}."
                )
                wa_events.append(send_meta_whatsapp(conn, order_id, "Student (Caution Notice)", order_obj["phone"], forfeit_msg))

            if wa_events:
                conn.commit()
            conn.close()
            order_obj["whatsappDispatch"] = wa_events
            return self.send_json(order_obj)

        return self.send_json({"error": "Not found"}, status=404)

    def do_DELETE(self):
        if not self.require_admin():
            return
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path.startswith("/api/products/"):
            prod_id = urllib.parse.unquote(path.split("/api/products/", 1)[1])
            conn = get_db()
            conn.execute("DELETE FROM reviews WHERE product_id = ?", (prod_id,))
            cur = conn.execute("DELETE FROM products WHERE id = ?", (prod_id,))
            conn.commit()
            conn.close()
            if cur.rowcount == 0:
                return self.send_json({"error": "Product not found"}, status=404)
            return self.send_json({"deleted": prod_id})

        if path.startswith("/api/orders/"):
            order_id = urllib.parse.unquote(path.split("/api/orders/", 1)[1])
            conn = get_db()
            conn.execute("DELETE FROM whatsapp_logs WHERE order_id = ?", (order_id,))
            cur = conn.execute("DELETE FROM orders WHERE id = ?", (order_id,))
            conn.commit()
            conn.close()
            if cur.rowcount == 0:
                return self.send_json({"error": "Order not found"}, status=404)
            return self.send_json({"deleted": order_id})

        if path.startswith("/api/reviews/"):
            rev_id = urllib.parse.unquote(path.split("/api/reviews/", 1)[1])
            conn = get_db()
            cur = conn.execute("DELETE FROM reviews WHERE id = ?", (rev_id,))
            conn.commit()
            conn.close()
            if cur.rowcount == 0:
                return self.send_json({"error": "Review not found"}, status=404)
            return self.send_json({"deleted": rev_id})

        return self.send_json({"error": "Not found"}, status=404)


if __name__ == "__main__":
    init_db()
    server = ThreadingHTTPServer(("0.0.0.0", PORT), MarioAPIHandler)
    print(f"Mario Collections Backend & Live Storefront running on http://localhost:{PORT}/", flush=True)
    server.serve_forever()
