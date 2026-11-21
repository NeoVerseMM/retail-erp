# Entity Relationship Diagrams (ERD) — Retail ERP SaaS

**Status:** Milestone 7 Baseline (Migration `0009`)  
**Companion Specification:** [DATABASE_DESIGN.md](./DATABASE_DESIGN.md)

> **Reading Guide**: Every table in the `business` schema includes `tenant_id` (`UUID NOT NULL`), exposes `UNIQUE (tenant_id, id)`, and enforces composite foreign keys `(tenant_id, ref_id)` to parent `business` tables.

---

## 1. Platform & Tenant RBAC

```mermaid
erDiagram
    tenants ||--o{ tenant_memberships : "has members"
    users ||--o{ tenant_memberships : "belongs to"
    users ||--o| user_preferences : "persists UI/theme/locale"
    users ||--o{ auth_refresh_tokens : "staff/platform sessions"
    tenants ||--o{ staff_invitations : "invites staff"
    tenants ||--o{ subscriptions : "subscribes"
    subscription_plans ||--o{ subscriptions : "defines tier"
    tenants ||--o{ platform_audit_logs : "audited in"
    tenants ||--o{ branches : "owns"
    tenants ||--o{ roles : "defines"
    tenants ||--o{ permissions : "catalogs"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "assigned via"
    tenant_memberships ||--o{ membership_role_assignments : "assigned roles"
    roles ||--o{ membership_role_assignments : "grants role"
    branches ||--o{ membership_role_assignments : "optional branch scope"

    tenants {
        uuid id PK
        string slug UK
        string name
        string name_secondary
        string status
        string workspace_mode
        string organization_group_slug
        boolean is_archived_workspace
        string default_currency
        int currency_scale
    }
    users {
        uuid id PK
        string email UK
        string password_hash
        string platform_role
    }
    user_preferences {
        uuid user_id PK_FK
        string navigation_layout
        string theme_mode
        string locale
        string table_density
        string default_workspace_mode
        boolean sidebar_collapsed
    }
    auth_refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid tenant_id
        string actor_audience
        string token_hash UK
    }
    roles {
        uuid id PK
        uuid tenant_id FK
        string name
        decimal max_discount_percent
    }
    branches {
        uuid id PK
        uuid tenant_id FK
        string code
        string name
        string name_secondary
    }
```

---

## 2. Catalog, Unit Conversions & Inventory

```mermaid
erDiagram
    categories ||--o{ categories : "parent category"
    categories ||--o{ products : "categorizes"
    brands ||--o{ products : "brands"
    units ||--o{ products : "base unit"
    products ||--o{ product_unit_conversions : "defines conversions"
    units ||--o{ product_unit_conversions : "converted unit"
    branches ||--o{ inventory : "holds stock"
    products ||--o{ inventory : "tracked in"
    branches ||--o{ inventory_movements : "records ledger"
    products ||--o{ inventory_movements : "movement for"
    branches ||--o{ stock_adjustments : "adjusts stock"
    products ||--o{ stock_adjustments : "adjusted product"

    products {
        uuid id PK
        uuid tenant_id FK
        string sku
        string name
        string name_secondary
        uuid base_unit_id FK
        decimal default_selling_price
        decimal average_cost
        decimal tax_rate
    }
    categories {
        uuid id PK
        uuid tenant_id FK
        string name
        string name_secondary
    }
    brands {
        uuid id PK
        uuid tenant_id FK
        string name
        string name_secondary
    }
    units {
        uuid id PK
        uuid tenant_id FK
        string code
        string name
        string name_secondary
    }
    product_unit_conversions {
        uuid id PK
        uuid tenant_id FK
        uuid product_id FK
        uuid unit_id FK
        decimal factor_to_base
    }
    inventory {
        uuid id PK
        uuid tenant_id FK
        uuid branch_id FK
        uuid product_id FK
        decimal quantity_on_hand
        decimal reserved_quantity
    }
    stock_adjustments {
        uuid id PK
        uuid tenant_id FK
        uuid branch_id FK
        uuid product_id FK
        decimal quantity_delta
        decimal unit_cost
    }
```

---

## 3. Suppliers & Procurement

```mermaid
erDiagram
    suppliers ||--o{ purchases : "supplies"
    branches ||--o{ purchases : "receives into"
    purchases ||--o{ purchase_items : "contains lines"
    products ||--o{ purchase_items : "purchased item"
    units ||--o{ purchase_items : "purchase unit"
    purchases ||--o{ purchase_payments : "settled by"
    suppliers ||--o{ purchase_payments : "paid to"

    suppliers {
        uuid id PK
        uuid tenant_id FK
        string code
        string name
        string name_secondary
    }
    purchases {
        uuid id PK
        uuid tenant_id FK
        uuid branch_id FK
        uuid supplier_id FK
        string purchase_number
        string status
        datetime due_at
        decimal total_amount
        decimal outstanding_amount
    }
    purchase_items {
        uuid id PK
        uuid tenant_id FK
        uuid purchase_id FK
        uuid product_id FK
        decimal ordered_quantity
        decimal received_quantity
        decimal conversion_factor
        decimal unit_cost
    }
```

---

## 4. Customers, Portal Sessions & Preferences, Sales, Invoices, Payments, Receipts & Returns

```mermaid
erDiagram
    customers ||--o{ customer_users : "portal login"
    customers ||--o{ customer_user_preferences : "portal preferences"
    customer_users ||--o| customer_user_preferences : "theme & EN/MY locale"
    customer_users ||--o{ customer_refresh_tokens : "portal sessions"
    customers ||--o{ sales : "places"
    branches ||--o{ sales : "processes"
    sales ||--o{ sale_items : "parked cart lines"
    products ||--o{ sale_items : "cart product"
    units ||--o{ sale_items : "cart unit"
    sales ||--o| invoices : "finalizes into"
    customers ||--o{ invoices : "billed to"
    invoices ||--o{ invoice_items : "contains lines"
    products ||--o{ invoice_items : "sold item"
    units ||--o{ invoice_items : "sold unit"
    invoices ||--o{ invoice_discounts : "applies discounts"
    customers ||--o{ payments : "remits"
    payments ||--o{ payment_allocations : "allocates"
    invoices ||--o{ payment_allocations : "settled by"
    payments ||--o{ receipts : "confirmed by"
    customers ||--o{ receipts : "receipt for"
    invoices ||--o{ sales_returns : "reversed by"
    customers ||--o{ sales_returns : "returned by"
    branches ||--o{ sales_returns : "processed at"
    sales_returns ||--o{ sales_return_items : "return lines"
    invoice_items ||--o{ sales_return_items : "reverses line"
    customers ||--o{ customer_credits : "store credit balance"

    customers {
        uuid id PK
        uuid tenant_id FK
        string code
        string name
        string name_secondary
        string phone
    }
    customer_user_preferences {
        uuid id PK
        uuid tenant_id FK
        uuid customer_id FK
        uuid customer_user_id FK
        string theme_mode
        string locale
    }
    invoices {
        uuid id PK
        uuid tenant_id FK
        uuid customer_id FK
        uuid sale_id FK
        string invoice_number
        string source_type
        string status
        uuid import_batch_id FK
        decimal grand_total
        decimal outstanding_amount
    }
    payment_allocations {
        uuid id PK
        uuid tenant_id FK
        uuid payment_id FK
        uuid invoice_id FK
        uuid customer_id FK
        decimal allocated_amount
    }
    customer_refresh_tokens {
        uuid id PK
        uuid tenant_id FK
        uuid customer_user_id FK
        string token_hash UK
    }
```

---

## 5. Loyalty, Expenses, Operations, Imports, Idempotency & Audit

```mermaid
erDiagram
    loyalty_programs ||--o{ loyalty_rules : "configures"
    loyalty_programs ||--o{ loyalty_accounts : "enrolls"
    customers ||--o| loyalty_accounts : "owns points"
    loyalty_accounts ||--o{ loyalty_transactions : "immutable ledger"
    customers ||--o{ loyalty_transactions : "customer points"
    loyalty_accounts ||--o{ loyalty_point_lots : "FIFO expiry lots"
    loyalty_transactions ||--o{ loyalty_point_lots : "earn lot"
    expense_categories ||--o{ expenses : "classifies"
    branches ||--o{ expenses : "incurs"
    file_attachments ||--o{ expenses : "evidences"
    file_attachments ||--o{ import_batches : "source file"
    import_batches ||--o{ invoices : "migrated batch"
    branches ||--o{ number_sequences : "optional branch scope"
    tenants ||--o{ settings : "configures"
    tenants ||--o{ idempotency_records : "API idempotency"
    tenants ||--o{ audit_logs : "records actions"

    expense_categories {
        uuid id PK
        uuid tenant_id FK
        string name
        string name_secondary
    }
    idempotency_records {
        uuid id PK
        uuid tenant_id FK
        string endpoint
        string idempotency_key
        string request_hash
        int response_status
    }
    import_batches {
        uuid id PK
        uuid tenant_id FK
        string import_type
        string status
        uuid attachment_id FK
    }
```
