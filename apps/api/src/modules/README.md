# NestJS Modular Monolith Modules

Every business module in `apps/api/src/modules/<module-name>/` follows Clean Architecture:

```text
<module>/
├── presentation/      # Controllers, HTTP DTOs, guards, decorators
├── application/       # Use cases, commands, queries, exported module facade/ports
├── domain/            # Entities, value objects, business rules, repository interfaces
└── infrastructure/    # Prisma repository implementations, mappers, adapters
```

## Planned Modules (24 Bounded Modules + Health)

1. `auth` (Staff, Portal & Platform auth, refresh rotation, `/api/v1/auth/*`)
2. `platform` (Platform tenant provisioning, plans, subscriptions, `/api/v1/platform/*`)
3. `tenants`
4. `users`
5. `roles`
6. `permissions`
7. `branches`
8. `products`
9. `categories`
10. `brands`
11. `units`
12. `inventory` (balances, `inventory_movements`, `stock_adjustments`)
13. `suppliers`
14. `purchases` (orders, receiving, `purchase_payments`)
15. `customers` (customer master, `customer_users`, Customer Portal read facades)
16. `sales` (POS carts, `sale_items`, `sales_returns`)
17. `invoices` (finalized/historical invoices, `invoice_items`, `invoice_discounts`, Excel/manual migration)
18. `payments` (`payments`, `payment_allocations`, customer credits)
19. `receipts`
20. `loyalty` (`loyalty_programs`, `loyalty_rules`, `loyalty_accounts`, `loyalty_transactions`)
21. `expenses` (`expense_categories`, `expenses`)
22. `reports` (read-optimized sales, valuation, AR/AP aging, loyalty reports)
23. `settings` (tenant settings, `number_sequences`, `file_attachments` / `StoragePort`, `import_batches`)
24. `audit-logs`

Rules:

- Domain and Application layers must never import `@prisma/client` directly.
- Cross-module communication must use exported application ports/facades or post-commit non-critical domain events — never circular imports (`forwardRef` prohibited) and never direct access to another module's Prisma repository.
- Compliance `audit_logs` writes execute inside the **same** `UnitOfWork` transaction as the audited mutation.
