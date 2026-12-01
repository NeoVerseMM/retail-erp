import { Injectable } from "@nestjs/common";
import {
  addMoney,
  buildMyanmarSearchVariants,
  formatBaseQuantity,
  roundMoney,
  roundQuantity,
} from "@retail-erp/shared-utils";
import { toSqlLikeContainsPattern } from "../../../common/infrastructure/database/sql-like.util.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  BranchScopeFilter,
  DashboardQueryData,
  ExpensesReportQueryData,
  InventoryValuationRow,
  LoyaltyReportQueryData,
  OpenApPurchaseRow,
  OpenArInvoiceRow,
  OpenSupplierDueRow,
  OwnerDashboardQueryData,
  ReportRepositoryPort,
  SalesSummaryQueryData,
} from "../domain/report.repository.js";

function buildBranchSql(alias: string, branchFilter: BranchScopeFilter): Prisma.Sql {
  const col = Prisma.raw(`"${alias}"."branch_id"`);
  if (branchFilter.branchId) {
    return Prisma.sql`AND ${col} = ${branchFilter.branchId}::uuid`;
  }
  if (branchFilter.allowedBranchIds) {
    if (branchFilter.allowedBranchIds.length === 0) {
      return Prisma.sql`AND FALSE`;
    }
    return Prisma.sql`AND ${col} = ANY(${[...branchFilter.allowedBranchIds]}::uuid[])`;
  }
  return Prisma.empty;
}

function buildProductSearchSql(searchTerm: string | undefined): Prisma.Sql {
  if (!searchTerm) {
    return Prisma.empty;
  }
  const variants = buildMyanmarSearchVariants(searchTerm);
  if (variants.length === 0) {
    return Prisma.empty;
  }
  const clauses = variants.map((variant) => {
    const pattern = toSqlLikeContainsPattern(variant);
    return Prisma.sql`("pr"."sku" ILIKE ${pattern} ESCAPE '\\' OR "pr"."name" ILIKE ${pattern} ESCAPE '\\' OR "pr"."name_secondary" ILIKE ${pattern} ESCAPE '\\')`;
  });
  return Prisma.sql`AND (${Prisma.join(clauses, " OR ")})`;
}

@Injectable()
export class PrismaReportRepository implements ReportRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async getTenantCurrencyInfo(
    tenantId: string,
  ): Promise<{ readonly defaultCurrency: string; readonly currencyScale: number }> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const tenant = await platformClient.tenant.findUnique({
      where: { id: tenantId },
      select: { defaultCurrency: true, currencyScale: true },
    });
    return {
      defaultCurrency: tenant?.defaultCurrency ?? "MMK",
      currencyScale: tenant?.currencyScale ?? 2,
    };
  }

  async getDashboardData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly asOf: Date;
    readonly timezone: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<DashboardQueryData> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyInfo = await this.getTenantCurrencyInfo(input.tenantId);
    const fromIso = input.from.toISOString();
    const toIso = input.to.toISOString();
    const asOfIso = input.asOf.toISOString();
    const invBranch = buildBranchSql("i", input.branchFilter);
    const srBranch = buildBranchSql("sr", input.branchFilter);
    const payBranch = buildBranchSql("p", input.branchFilter);
    const puBranch = buildBranchSql("pu", input.branchFilter);
    const expBranch = buildBranchSql("e", input.branchFilter);
    const invStockBranch = buildBranchSql("inv", input.branchFilter);

    const [
      liveAgg,
      retAgg,
      grossCogsRows,
      retCogsRows,
      payMixRows,
      arAgg,
      apAgg,
      expAgg,
      stockAgg,
      pendingPuRows,
      dailySales,
      dailyReturns,
      dailyPayments,
      dailyExpenses,
      topProductRows,
      topProductReturnRows,
      lowStockRows,
      recentInvoiceRows,
    ] = await Promise.all([
      tx.$queryRaw<
        Array<{
          cnt: bigint;
          subtotal: { toString(): string };
          discount_total: { toString(): string };
          tax_total: { toString(): string };
          grand_total: { toString(): string };
        }>
      >`
        SELECT
          COUNT(*)::bigint AS "cnt",
          COALESCE(SUM("i"."subtotal"), 0) AS "subtotal",
          COALESCE(SUM("i"."discount_total"), 0) AS "discount_total",
          COALESCE(SUM("i"."tax_total"), 0) AS "tax_total",
          COALESCE(SUM("i"."grand_total"), 0) AS "grand_total"
        FROM "business"."invoices" "i"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."source_type" = 'LIVE_SALE'
          AND "i"."status" = 'FINALIZED'
          AND "i"."issued_at" >= ${fromIso}::timestamptz
          AND "i"."issued_at" <= ${toIso}::timestamptz
          ${invBranch}
      `,
      tx.$queryRaw<
        Array<{ total_refund: { toString(): string }; tax_refund: { toString(): string } }>
      >`
        SELECT
          COALESCE((
            SELECT SUM("s2"."total_refund_amount")
            FROM "business"."sales_returns" "s2"
            WHERE "s2"."tenant_id" = ${input.tenantId}::uuid
              AND "s2"."created_at" >= ${fromIso}::timestamptz
              AND "s2"."created_at" <= ${toIso}::timestamptz
              ${buildBranchSql("s2", input.branchFilter)}
          ), 0) AS "total_refund",
          COALESCE(SUM("sri"."tax_refund_amount"), 0) AS "tax_refund"
        FROM "business"."sales_returns" "sr"
        LEFT JOIN "business"."sales_return_items" "sri"
          ON "sri"."tenant_id" = "sr"."tenant_id"
          AND "sri"."sales_return_id" = "sr"."id"
        WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
          AND "sr"."created_at" >= ${fromIso}::timestamptz
          AND "sr"."created_at" <= ${toIso}::timestamptz
          ${srBranch}
      `,
      tx.$queryRaw<Array<{ gross_cogs: { toString(): string } }>>`
        SELECT COALESCE(SUM(ABS("m"."quantity_delta") * "m"."unit_cost"), 0) AS "gross_cogs"
        FROM "business"."inventory_movements" "m"
        JOIN "business"."invoices" "i"
          ON "i"."tenant_id" = "m"."tenant_id"
          AND "i"."id" = "m"."reference_id"
        WHERE "m"."tenant_id" = ${input.tenantId}::uuid
          AND "m"."movement_type" = 'SALE_OUT'
          AND "m"."reference_type" = 'INVOICE'
          AND "i"."source_type" = 'LIVE_SALE'
          AND "i"."status" = 'FINALIZED'
          AND "i"."issued_at" >= ${fromIso}::timestamptz
          AND "i"."issued_at" <= ${toIso}::timestamptz
          ${invBranch}
      `,
      tx.$queryRaw<Array<{ returned_cogs: { toString(): string } }>>`
        SELECT COALESCE(SUM(
          "m"."quantity_delta" * COALESCE(
            NULLIF("m"."unit_cost", 0),
            NULLIF((
              SELECT AVG("m_out"."unit_cost")
              FROM "business"."inventory_movements" "m_out"
              WHERE "m_out"."tenant_id" = "m"."tenant_id"
                AND "m_out"."reference_type" = 'INVOICE'
                AND "m_out"."reference_id" = "sr"."invoice_id"
                AND "m_out"."product_id" = "m"."product_id"
                AND "m_out"."movement_type" = 'SALE_OUT'
            ), 0),
            "pr"."average_cost"
          )
        ), 0) AS "returned_cogs"
        FROM "business"."inventory_movements" "m"
        JOIN "business"."sales_returns" "sr"
          ON "sr"."tenant_id" = "m"."tenant_id"
          AND "sr"."id" = "m"."reference_id"
        JOIN "business"."products" "pr"
          ON "pr"."tenant_id" = "m"."tenant_id"
          AND "pr"."id" = "m"."product_id"
        WHERE "m"."tenant_id" = ${input.tenantId}::uuid
          AND "m"."movement_type" = 'RETURN_IN'
          AND "m"."reference_type" = 'SALES_RETURN'
          AND "sr"."created_at" >= ${fromIso}::timestamptz
          AND "sr"."created_at" <= ${toIso}::timestamptz
          ${srBranch}
      `,
      tx.$queryRaw<
        Array<{ payment_method: string; cnt: bigint; total_amount: { toString(): string } }>
      >`
        SELECT
          "p"."payment_method"::text AS "payment_method",
          COUNT(*)::bigint AS "cnt",
          COALESCE(SUM("p"."amount"), 0) AS "total_amount"
        FROM "business"."payments" "p"
        WHERE "p"."tenant_id" = ${input.tenantId}::uuid
          AND "p"."status" = 'POSTED'
          AND "p"."paid_at" >= ${fromIso}::timestamptz
          AND "p"."paid_at" <= ${toIso}::timestamptz
          ${payBranch}
        GROUP BY "p"."payment_method"
        ORDER BY "total_amount" DESC
      `,
      tx.$queryRaw<Array<{ outstanding_ar: { toString(): string }; overdue_cnt: bigint }>>`
        SELECT
          COALESCE(SUM("i"."outstanding_amount"), 0) AS "outstanding_ar",
          COUNT(*) FILTER (
            WHERE "i"."due_at" IS NOT NULL AND "i"."due_at" < ${asOfIso}::timestamptz
          )::bigint AS "overdue_cnt"
        FROM "business"."invoices" "i"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."status" IN ('FINALIZED', 'MIGRATED')
          AND "i"."outstanding_amount" > 0
          ${invBranch}
      `,
      tx.$queryRaw<Array<{ outstanding_ap: { toString(): string } }>>`
        SELECT COALESCE(SUM("pu"."outstanding_amount"), 0) AS "outstanding_ap"
        FROM "business"."purchases" "pu"
        WHERE "pu"."tenant_id" = ${input.tenantId}::uuid
          AND "pu"."status" IN ('PARTIALLY_RECEIVED', 'RECEIVED')
          AND "pu"."outstanding_amount" > 0
          ${puBranch}
      `,
      tx.$queryRaw<Array<{ total_expenses: { toString(): string } }>>`
        SELECT COALESCE(SUM("e"."amount"), 0) AS "total_expenses"
        FROM "business"."expenses" "e"
        WHERE "e"."tenant_id" = ${input.tenantId}::uuid
          AND "e"."status" = 'POSTED'
          AND "e"."incurred_at" >= ${fromIso}::timestamptz
          AND "e"."incurred_at" <= ${toIso}::timestamptz
          ${expBranch}
      `,
      tx.$queryRaw<Array<{ total_value: { toString(): string }; low_stock_cnt: bigint }>>`
        SELECT
          COALESCE(SUM("inv"."quantity_on_hand" * "pr"."average_cost"), 0) AS "total_value",
          COUNT(*) FILTER (
            WHERE (
              ("pr"."reorder_level" > 0 AND "inv"."quantity_on_hand" <= "pr"."reorder_level")
              OR ("pr"."reorder_level" <= 0 AND "inv"."quantity_on_hand" <= 0)
            )
          )::bigint AS "low_stock_cnt"
        FROM "business"."inventory" "inv"
        JOIN "business"."products" "pr"
          ON "pr"."tenant_id" = "inv"."tenant_id" AND "pr"."id" = "inv"."product_id"
        WHERE "inv"."tenant_id" = ${input.tenantId}::uuid
          AND "pr"."archived_at" IS NULL
          AND "pr"."is_active" = true
          ${invStockBranch}
      `,
      tx.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*)::bigint AS "cnt"
        FROM "business"."purchases" "pu"
        WHERE "pu"."tenant_id" = ${input.tenantId}::uuid
          AND "pu"."status" IN ('DRAFT', 'PARTIALLY_RECEIVED')
          ${puBranch}
      `,
      tx.$queryRaw<Array<{ day: string; sales_total: { toString(): string } }>>`
        SELECT
          to_char("i"."issued_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM-DD') AS "day",
          COALESCE(SUM("i"."grand_total"), 0) AS "sales_total"
        FROM "business"."invoices" "i"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."source_type" = 'LIVE_SALE'
          AND "i"."status" = 'FINALIZED'
          AND "i"."issued_at" >= ${fromIso}::timestamptz
          AND "i"."issued_at" <= ${toIso}::timestamptz
          ${invBranch}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      tx.$queryRaw<Array<{ day: string; returns_total: { toString(): string } }>>`
        SELECT
          to_char("sr"."created_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM-DD') AS "day",
          COALESCE(SUM("sr"."total_refund_amount"), 0) AS "returns_total"
        FROM "business"."sales_returns" "sr"
        WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
          AND "sr"."created_at" >= ${fromIso}::timestamptz
          AND "sr"."created_at" <= ${toIso}::timestamptz
          ${srBranch}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      tx.$queryRaw<Array<{ day: string; amount_total: { toString(): string } }>>`
        SELECT
          to_char("p"."paid_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM-DD') AS "day",
          COALESCE(SUM("p"."amount"), 0) AS "amount_total"
        FROM "business"."payments" "p"
        WHERE "p"."tenant_id" = ${input.tenantId}::uuid
          AND "p"."status" = 'POSTED'
          AND "p"."paid_at" >= ${fromIso}::timestamptz
          AND "p"."paid_at" <= ${toIso}::timestamptz
          ${payBranch}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      tx.$queryRaw<Array<{ day: string; amount_total: { toString(): string } }>>`
        SELECT
          to_char("e"."incurred_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM-DD') AS "day",
          COALESCE(SUM("e"."amount"), 0) AS "amount_total"
        FROM "business"."expenses" "e"
        WHERE "e"."tenant_id" = ${input.tenantId}::uuid
          AND "e"."status" = 'POSTED'
          AND "e"."incurred_at" >= ${fromIso}::timestamptz
          AND "e"."incurred_at" <= ${toIso}::timestamptz
          ${expBranch}
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      tx.$queryRaw<
        Array<{
          product_id: string;
          sku: string;
          name: string;
          name_secondary: string | null;
          base_unit_name: string;
          qty_sold: { toString(): string };
          gross_amount: { toString(): string };
        }>
      >`
        SELECT
          "pr"."id" AS "product_id",
          "pr"."sku" AS "sku",
          "pr"."name" AS "name",
          "pr"."name_secondary" AS "name_secondary",
          "u"."name" AS "base_unit_name",
          COALESCE(SUM("ii"."base_quantity"), 0) AS "qty_sold",
          COALESCE(SUM("ii"."line_total"), 0) AS "gross_amount"
        FROM "business"."invoice_items" "ii"
        JOIN "business"."invoices" "i"
          ON "i"."tenant_id" = "ii"."tenant_id" AND "i"."id" = "ii"."invoice_id"
        JOIN "business"."products" "pr"
          ON "pr"."tenant_id" = "ii"."tenant_id" AND "pr"."id" = "ii"."product_id"
        JOIN "business"."units" "u"
          ON "u"."tenant_id" = "pr"."tenant_id" AND "u"."id" = "pr"."base_unit_id"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."source_type" = 'LIVE_SALE'
          AND "i"."status" = 'FINALIZED'
          AND "i"."issued_at" >= ${fromIso}::timestamptz
          AND "i"."issued_at" <= ${toIso}::timestamptz
          ${invBranch}
        GROUP BY "pr"."id", "pr"."sku", "pr"."name", "pr"."name_secondary", "u"."name"
      `,
      tx.$queryRaw<
        Array<{
          product_id: string;
          qty_ret: { toString(): string };
          ret_amount: { toString(): string };
        }>
      >`
        SELECT
          "sri"."product_id" AS "product_id",
          COALESCE(SUM("sri"."base_quantity"), 0) AS "qty_ret",
          COALESCE(SUM("sri"."line_total"), 0) AS "ret_amount"
        FROM "business"."sales_return_items" "sri"
        JOIN "business"."sales_returns" "sr"
          ON "sr"."tenant_id" = "sri"."tenant_id" AND "sr"."id" = "sri"."sales_return_id"
        WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
          AND "sri"."product_id" IS NOT NULL
          AND "sr"."created_at" >= ${fromIso}::timestamptz
          AND "sr"."created_at" <= ${toIso}::timestamptz
          ${srBranch}
        GROUP BY "sri"."product_id"
      `,
      tx.$queryRaw<
        Array<{
          product_id: string;
          branch_id: string;
          branch_name: string;
          sku: string;
          name: string;
          name_secondary: string | null;
          quantity_on_hand: { toString(): string };
          reorder_level: { toString(): string };
        }>
      >`
        SELECT
          "pr"."id" AS "product_id",
          "br"."id" AS "branch_id",
          "br"."name" AS "branch_name",
          "pr"."sku" AS "sku",
          "pr"."name" AS "name",
          "pr"."name_secondary" AS "name_secondary",
          "inv"."quantity_on_hand",
          "pr"."reorder_level"
        FROM "business"."inventory" "inv"
        JOIN "business"."branches" "br"
          ON "br"."tenant_id" = "inv"."tenant_id" AND "br"."id" = "inv"."branch_id"
        JOIN "business"."products" "pr"
          ON "pr"."tenant_id" = "inv"."tenant_id" AND "pr"."id" = "inv"."product_id"
        WHERE "inv"."tenant_id" = ${input.tenantId}::uuid
          AND "pr"."archived_at" IS NULL
          AND "pr"."is_active" = true
          AND (
            ("pr"."reorder_level" > 0 AND "inv"."quantity_on_hand" <= "pr"."reorder_level")
            OR ("pr"."reorder_level" <= 0 AND "inv"."quantity_on_hand" <= 0)
          )
          ${invStockBranch}
        ORDER BY ("inv"."quantity_on_hand" - "pr"."reorder_level") ASC, "inv"."quantity_on_hand" ASC, "pr"."name" ASC
        LIMIT 10
      `,
      tx.$queryRaw<
        Array<{
          id: string;
          invoice_number: string;
          customer_name: string;
          customer_name_secondary: string | null;
          issued_at: Date;
          grand_total: { toString(): string };
          outstanding_amount: { toString(): string };
          status: string;
        }>
      >`
        SELECT
          "i"."id" AS "id",
          COALESCE("i"."invoice_number", "i"."original_invoice_number", "i"."id"::text) AS "invoice_number",
          "c"."name" AS "customer_name",
          "c"."name_secondary" AS "customer_name_secondary",
          "i"."issued_at" AS "issued_at",
          "i"."grand_total" AS "grand_total",
          "i"."outstanding_amount" AS "outstanding_amount",
          "i"."status"::text AS "status"
        FROM "business"."invoices" "i"
        JOIN "business"."customers" "c"
          ON "c"."tenant_id" = "i"."tenant_id" AND "c"."id" = "i"."customer_id"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."status" <> 'DRAFT'
          ${invBranch}
        ORDER BY "i"."issued_at" DESC, "i"."created_at" DESC
        LIMIT 10
      `,
    ]);

    const live = liveAgg[0];
    const ret = retAgg[0];
    const ar = arAgg[0];
    const ap = apAgg[0];
    const exp = expAgg[0];
    const stock = stockAgg[0];
    const pendingPu = pendingPuRows[0];

    let collectedPaymentsTotal = "0.00";
    for (const row of payMixRows) {
      collectedPaymentsTotal = addMoney(collectedPaymentsTotal, row.total_amount.toString(), 2);
    }

    const topProductReturnByProduct = new Map(
      topProductReturnRows.map((r) => [
        r.product_id,
        {
          qty: formatBaseQuantity(r.qty_ret.toString()),
          amount: roundMoney(r.ret_amount.toString(), 2),
        },
      ]),
    );

    return {
      currency: currencyInfo.defaultCurrency,
      currencyScale: currencyInfo.currencyScale,
      liveInvoices: {
        invoiceCount: Number(live?.cnt ?? 0n),
        subtotal: roundMoney(live?.subtotal.toString() ?? "0", 2),
        discountTotal: roundMoney(live?.discount_total.toString() ?? "0", 2),
        taxTotal: roundMoney(live?.tax_total.toString() ?? "0", 2),
        grandTotal: roundMoney(live?.grand_total.toString() ?? "0", 2),
      },
      returnsSummary: {
        totalRefundAmount: roundMoney(ret?.total_refund.toString() ?? "0", 2),
        taxRefundAmount: roundMoney(ret?.tax_refund.toString() ?? "0", 2),
      },
      grossCogs: roundMoney(grossCogsRows[0]?.gross_cogs.toString() ?? "0", 2),
      returnedCogs: roundMoney(retCogsRows[0]?.returned_cogs.toString() ?? "0", 2),
      collectedPaymentsTotal,
      outstandingAr: roundMoney(ar?.outstanding_ar.toString() ?? "0", 2),
      overdueInvoiceCount: Number(ar?.overdue_cnt ?? 0n),
      outstandingAp: roundMoney(ap?.outstanding_ap.toString() ?? "0", 2),
      operatingExpensesTotal: roundMoney(exp?.total_expenses.toString() ?? "0", 2),
      inventoryWacValue: roundMoney(stock?.total_value.toString() ?? "0", 2),
      lowStockCount: Number(stock?.low_stock_cnt ?? 0n),
      pendingPurchaseCount: Number(pendingPu?.cnt ?? 0n),
      dailySalesRows: dailySales.map((d) => ({
        day: d.day,
        salesTotal: roundMoney(d.sales_total.toString(), 2),
      })),
      dailyReturnRows: dailyReturns.map((r) => ({
        day: r.day,
        returnsTotal: roundMoney(r.returns_total.toString(), 2),
      })),
      dailyPaymentRows: dailyPayments.map((p) => ({
        day: p.day,
        amountTotal: roundMoney(p.amount_total.toString(), 2),
      })),
      dailyExpenseRows: dailyExpenses.map((e) => ({
        day: e.day,
        amountTotal: roundMoney(e.amount_total.toString(), 2),
      })),
      paymentMix: payMixRows.map((p) => ({
        method: p.payment_method,
        amount: roundMoney(p.total_amount.toString(), 2),
        count: Number(p.cnt),
      })),
      topProductSalesRows: topProductRows.map((p) => {
        const retRow = topProductReturnByProduct.get(p.product_id);
        return {
          productId: p.product_id,
          sku: p.sku,
          name: p.name,
          nameSecondary: p.name_secondary,
          baseUnitName: p.base_unit_name,
          quantitySold: formatBaseQuantity(p.qty_sold.toString()),
          grossRevenue: roundMoney(p.gross_amount.toString(), 2),
          quantityReturned: retRow?.qty ?? "0.0000",
          returnedRevenue: retRow?.amount ?? "0.00",
        };
      }),
      lowStockItems: lowStockRows.map((item) => ({
        productId: item.product_id,
        branchId: item.branch_id,
        branchName: item.branch_name,
        sku: item.sku,
        name: item.name,
        nameSecondary: item.name_secondary,
        quantityOnHand: formatBaseQuantity(item.quantity_on_hand.toString()),
        reorderLevel: formatBaseQuantity(item.reorder_level.toString()),
      })),
      recentInvoices: recentInvoiceRows.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoice_number,
        customerName: inv.customer_name,
        customerNameSecondary: inv.customer_name_secondary,
        issuedAt: inv.issued_at,
        grandTotal: roundMoney(inv.grand_total.toString(), 2),
        outstandingAmount: roundMoney(inv.outstanding_amount.toString(), 2),
        status: inv.status,
      })),
    };
  }

  async getSalesSummaryData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly timezone: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<SalesSummaryQueryData> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyInfo = await this.getTenantCurrencyInfo(input.tenantId);
    const fromIso = input.from.toISOString();
    const toIso = input.to.toISOString();
    const invBranch = buildBranchSql("i", input.branchFilter);
    const srBranch = buildBranchSql("sr", input.branchFilter);
    const payBranch = buildBranchSql("p", input.branchFilter);

    const liveAgg = await tx.$queryRaw<
      Array<{
        cnt: bigint;
        subtotal: { toString(): string };
        discount_total: { toString(): string };
        tax_total: { toString(): string };
        grand_total: { toString(): string };
      }>
    >`
      SELECT
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("i"."subtotal"), 0) AS "subtotal",
        COALESCE(SUM("i"."discount_total"), 0) AS "discount_total",
        COALESCE(SUM("i"."tax_total"), 0) AS "tax_total",
        COALESCE(SUM("i"."grand_total"), 0) AS "grand_total"
      FROM "business"."invoices" "i"
      WHERE "i"."tenant_id" = ${input.tenantId}::uuid
        AND "i"."source_type" = 'LIVE_SALE'
        AND "i"."status" = 'FINALIZED'
        AND "i"."issued_at" >= ${fromIso}::timestamptz
        AND "i"."issued_at" <= ${toIso}::timestamptz
        ${invBranch}
    `;

    const histAgg = await tx.$queryRaw<
      Array<{
        cnt: bigint;
        grand_total: { toString(): string };
        outstanding_amount: { toString(): string };
      }>
    >`
      SELECT
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("i"."grand_total"), 0) AS "grand_total",
        COALESCE(SUM("i"."outstanding_amount"), 0) AS "outstanding_amount"
      FROM "business"."invoices" "i"
      WHERE "i"."tenant_id" = ${input.tenantId}::uuid
        AND "i"."source_type" IN ('HISTORICAL_MANUAL', 'HISTORICAL_IMPORT')
        AND "i"."status" = 'MIGRATED'
        AND "i"."issued_at" >= ${fromIso}::timestamptz
        AND "i"."issued_at" <= ${toIso}::timestamptz
        ${invBranch}
    `;

    const retAgg = await tx.$queryRaw<
      Array<{
        cnt: bigint;
        total_refund: { toString(): string };
        tax_refund: { toString(): string };
      }>
    >`
      SELECT
        COUNT(DISTINCT "sr"."id")::bigint AS "cnt",
        COALESCE((
          SELECT SUM("s2"."total_refund_amount")
          FROM "business"."sales_returns" "s2"
          WHERE "s2"."tenant_id" = ${input.tenantId}::uuid
            AND "s2"."created_at" >= ${fromIso}::timestamptz
            AND "s2"."created_at" <= ${toIso}::timestamptz
            ${buildBranchSql("s2", input.branchFilter)}
        ), 0) AS "total_refund",
        COALESCE(SUM("sri"."tax_refund_amount"), 0) AS "tax_refund"
      FROM "business"."sales_returns" "sr"
      LEFT JOIN "business"."sales_return_items" "sri"
        ON "sri"."tenant_id" = "sr"."tenant_id"
        AND "sri"."sales_return_id" = "sr"."id"
      WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
        AND "sr"."created_at" >= ${fromIso}::timestamptz
        AND "sr"."created_at" <= ${toIso}::timestamptz
        ${srBranch}
    `;

    const grossCogsRows = await tx.$queryRaw<Array<{ gross_cogs: { toString(): string } }>>`
      SELECT COALESCE(SUM(ABS("m"."quantity_delta") * "m"."unit_cost"), 0) AS "gross_cogs"
      FROM "business"."inventory_movements" "m"
      JOIN "business"."invoices" "i"
        ON "i"."tenant_id" = "m"."tenant_id"
        AND "i"."id" = "m"."reference_id"
      WHERE "m"."tenant_id" = ${input.tenantId}::uuid
        AND "m"."movement_type" = 'SALE_OUT'
        AND "m"."reference_type" = 'INVOICE'
        AND "i"."source_type" = 'LIVE_SALE'
        AND "i"."status" = 'FINALIZED'
        AND "i"."issued_at" >= ${fromIso}::timestamptz
        AND "i"."issued_at" <= ${toIso}::timestamptz
        ${invBranch}
    `;

    const retCogsRows = await tx.$queryRaw<Array<{ returned_cogs: { toString(): string } }>>`
      SELECT COALESCE(SUM(
        "m"."quantity_delta" * COALESCE(
          NULLIF("m"."unit_cost", 0),
          NULLIF((
            SELECT AVG("m_out"."unit_cost")
            FROM "business"."inventory_movements" "m_out"
            WHERE "m_out"."tenant_id" = "m"."tenant_id"
              AND "m_out"."reference_type" = 'INVOICE'
              AND "m_out"."reference_id" = "sr"."invoice_id"
              AND "m_out"."product_id" = "m"."product_id"
              AND "m_out"."movement_type" = 'SALE_OUT'
          ), 0),
          "pr"."average_cost"
        )
      ), 0) AS "returned_cogs"
      FROM "business"."inventory_movements" "m"
      JOIN "business"."sales_returns" "sr"
        ON "sr"."tenant_id" = "m"."tenant_id"
        AND "sr"."id" = "m"."reference_id"
      JOIN "business"."products" "pr"
        ON "pr"."tenant_id" = "m"."tenant_id"
        AND "pr"."id" = "m"."product_id"
      WHERE "m"."tenant_id" = ${input.tenantId}::uuid
        AND "m"."movement_type" = 'RETURN_IN'
        AND "m"."reference_type" = 'SALES_RETURN'
        AND "sr"."created_at" >= ${fromIso}::timestamptz
        AND "sr"."created_at" <= ${toIso}::timestamptz
        ${srBranch}
    `;

    const payRows = await tx.$queryRaw<
      Array<{ payment_method: string; cnt: bigint; total_amount: { toString(): string } }>
    >`
      SELECT
        "p"."payment_method"::text AS "payment_method",
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("p"."amount"), 0) AS "total_amount"
      FROM "business"."payments" "p"
      WHERE "p"."tenant_id" = ${input.tenantId}::uuid
        AND "p"."status" = 'POSTED'
        AND "p"."paid_at" >= ${fromIso}::timestamptz
        AND "p"."paid_at" <= ${toIso}::timestamptz
        ${payBranch}
      GROUP BY "p"."payment_method"
      ORDER BY "total_amount" DESC
    `;

    const dailySales = await tx.$queryRaw<
      Array<{ day: string; sales_total: { toString(): string }; cnt: bigint }>
    >`
      SELECT
        to_char("i"."issued_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM-DD') AS "day",
        COALESCE(SUM("i"."grand_total"), 0) AS "sales_total",
        COUNT(*)::bigint AS "cnt"
      FROM "business"."invoices" "i"
      WHERE "i"."tenant_id" = ${input.tenantId}::uuid
        AND "i"."source_type" = 'LIVE_SALE'
        AND "i"."status" = 'FINALIZED'
        AND "i"."issued_at" >= ${fromIso}::timestamptz
        AND "i"."issued_at" <= ${toIso}::timestamptz
        ${invBranch}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    const dailyReturns = await tx.$queryRaw<
      Array<{ day: string; returns_total: { toString(): string } }>
    >`
      SELECT
        to_char("sr"."created_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM-DD') AS "day",
        COALESCE(SUM("sr"."total_refund_amount"), 0) AS "returns_total"
      FROM "business"."sales_returns" "sr"
      WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
        AND "sr"."created_at" >= ${fromIso}::timestamptz
        AND "sr"."created_at" <= ${toIso}::timestamptz
        ${srBranch}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    const productSoldRows = await tx.$queryRaw<
      Array<{
        product_id: string;
        sku: string;
        name: string;
        qty_sold: { toString(): string };
        gross_amount: { toString(): string };
      }>
    >`
      SELECT
        "pr"."id" AS "product_id",
        "pr"."sku" AS "sku",
        "pr"."name" AS "name",
        COALESCE(SUM("ii"."base_quantity"), 0) AS "qty_sold",
        COALESCE(SUM("ii"."line_total"), 0) AS "gross_amount"
      FROM "business"."invoice_items" "ii"
      JOIN "business"."invoices" "i"
        ON "i"."tenant_id" = "ii"."tenant_id"
        AND "i"."id" = "ii"."invoice_id"
      JOIN "business"."products" "pr"
        ON "pr"."tenant_id" = "ii"."tenant_id"
        AND "pr"."id" = "ii"."product_id"
      WHERE "i"."tenant_id" = ${input.tenantId}::uuid
        AND "i"."source_type" = 'LIVE_SALE'
        AND "i"."status" = 'FINALIZED'
        AND "i"."issued_at" >= ${fromIso}::timestamptz
        AND "i"."issued_at" <= ${toIso}::timestamptz
        ${invBranch}
      GROUP BY "pr"."id", "pr"."sku", "pr"."name"
    `;

    const productReturnRows = await tx.$queryRaw<
      Array<{
        product_id: string;
        qty_ret: { toString(): string };
        ret_amount: { toString(): string };
      }>
    >`
      SELECT
        "sri"."product_id" AS "product_id",
        COALESCE(SUM("sri"."base_quantity"), 0) AS "qty_ret",
        COALESCE(SUM("sri"."line_total"), 0) AS "ret_amount"
      FROM "business"."sales_return_items" "sri"
      JOIN "business"."sales_returns" "sr"
        ON "sr"."tenant_id" = "sri"."tenant_id"
        AND "sr"."id" = "sri"."sales_return_id"
      WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
        AND "sri"."product_id" IS NOT NULL
        AND "sr"."created_at" >= ${fromIso}::timestamptz
        AND "sr"."created_at" <= ${toIso}::timestamptz
        ${srBranch}
      GROUP BY "sri"."product_id"
    `;

    const retByProduct = new Map(
      productReturnRows.map((r) => [
        r.product_id,
        {
          qty: formatBaseQuantity(r.qty_ret.toString()),
          amount: roundMoney(r.ret_amount.toString(), 2),
        },
      ]),
    );

    const live = liveAgg[0];
    const hist = histAgg[0];
    const ret = retAgg[0];

    return {
      currency: currencyInfo.defaultCurrency,
      currencyScale: currencyInfo.currencyScale,
      liveInvoices: {
        invoiceCount: Number(live?.cnt ?? 0n),
        subtotal: roundMoney(live?.subtotal.toString() ?? "0", 2),
        discountTotal: roundMoney(live?.discount_total.toString() ?? "0", 2),
        taxTotal: roundMoney(live?.tax_total.toString() ?? "0", 2),
        grandTotal: roundMoney(live?.grand_total.toString() ?? "0", 2),
      },
      historicalMigrated: {
        invoiceCount: Number(hist?.cnt ?? 0n),
        grandTotal: roundMoney(hist?.grand_total.toString() ?? "0", 2),
        outstandingAmount: roundMoney(hist?.outstanding_amount.toString() ?? "0", 2),
      },
      returnsSummary: {
        returnCount: Number(ret?.cnt ?? 0n),
        totalRefundAmount: roundMoney(ret?.total_refund.toString() ?? "0", 2),
        taxRefundAmount: roundMoney(ret?.tax_refund.toString() ?? "0", 2),
      },
      grossCogs: roundMoney(grossCogsRows[0]?.gross_cogs.toString() ?? "0", 2),
      returnedCogs: roundMoney(retCogsRows[0]?.returned_cogs.toString() ?? "0", 2),
      paymentsByMethod: payRows.map((p) => ({
        paymentMethod: p.payment_method,
        count: Number(p.cnt),
        totalAmount: roundMoney(p.total_amount.toString(), 2),
      })),
      dailySalesRows: dailySales.map((d) => ({
        day: d.day,
        salesTotal: roundMoney(d.sales_total.toString(), 2),
        invoiceCount: Number(d.cnt),
      })),
      dailyReturnRows: dailyReturns.map((r) => ({
        day: r.day,
        returnsTotal: roundMoney(r.returns_total.toString(), 2),
      })),
      productSalesRows: productSoldRows.map((p) => {
        const retItem = retByProduct.get(p.product_id);
        return {
          productId: p.product_id,
          sku: p.sku,
          productName: p.name,
          baseQuantitySold: formatBaseQuantity(p.qty_sold.toString()),
          grossAmount: roundMoney(p.gross_amount.toString(), 2),
          baseQuantityReturned: retItem?.qty ?? "0.0000",
          returnedAmount: retItem?.amount ?? "0.00",
        };
      }),
    };
  }

  async getInventoryValuationData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly categoryId?: string;
    readonly lowStockOnly: boolean;
    readonly search?: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly currency: string;
    readonly currencyScale: number;
    readonly rows: readonly InventoryValuationRow[];
    readonly totalItems: number;
    readonly summary: {
      readonly totalSkus: number;
      readonly totalQuantityOnHand: string;
      readonly totalInventoryValue: string;
      readonly lowStockCount: number;
    };
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyInfo = await this.getTenantCurrencyInfo(input.tenantId);
    const invBranch = buildBranchSql("inv", input.branchFilter);
    const catSql = input.categoryId
      ? Prisma.sql`AND "pr"."category_id" = ${input.categoryId}::uuid`
      : Prisma.empty;
    const lowStockCondition = Prisma.sql`(
      ("pr"."reorder_level" > 0 AND "inv"."quantity_on_hand" <= "pr"."reorder_level")
      OR ("pr"."reorder_level" <= 0 AND "inv"."quantity_on_hand" <= 0)
    )`;
    const lowStockSql = input.lowStockOnly ? Prisma.sql`AND ${lowStockCondition}` : Prisma.empty;
    const searchTerm = input.search?.trim();
    const searchSql = buildProductSearchSql(searchTerm);

    const aggRows = await tx.$queryRaw<
      Array<{
        cnt: bigint;
        total_qty: { toString(): string };
        total_value: { toString(): string };
        low_stock_cnt: bigint;
      }>
    >`
      SELECT
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("inv"."quantity_on_hand"), 0) AS "total_qty",
        COALESCE(SUM("inv"."quantity_on_hand" * "pr"."average_cost"), 0) AS "total_value",
        COUNT(*) FILTER (WHERE ${lowStockCondition})::bigint AS "low_stock_cnt"
      FROM "business"."inventory" "inv"
      JOIN "business"."branches" "br"
        ON "br"."tenant_id" = "inv"."tenant_id" AND "br"."id" = "inv"."branch_id"
      JOIN "business"."products" "pr"
        ON "pr"."tenant_id" = "inv"."tenant_id" AND "pr"."id" = "inv"."product_id"
      WHERE "inv"."tenant_id" = ${input.tenantId}::uuid
        AND "pr"."archived_at" IS NULL
        ${invBranch}
        ${catSql}
        ${lowStockSql}
        ${searchSql}
    `;

    const offset = (input.page - 1) * input.limit;
    const rows = await tx.$queryRaw<
      Array<{
        branch_id: string;
        branch_code: string;
        branch_name: string;
        product_id: string;
        sku: string;
        product_name: string;
        category_name: string | null;
        base_unit_code: string;
        quantity_on_hand: { toString(): string };
        reserved_quantity: { toString(): string };
        average_cost: { toString(): string };
        reorder_level: { toString(): string };
      }>
    >`
      SELECT
        "inv"."branch_id",
        "br"."code" AS "branch_code",
        "br"."name" AS "branch_name",
        "inv"."product_id",
        "pr"."sku",
        "pr"."name" AS "product_name",
        "cat"."name" AS "category_name",
        "u"."code" AS "base_unit_code",
        "inv"."quantity_on_hand",
        "inv"."reserved_quantity",
        "pr"."average_cost",
        "pr"."reorder_level"
      FROM "business"."inventory" "inv"
      JOIN "business"."branches" "br"
        ON "br"."tenant_id" = "inv"."tenant_id" AND "br"."id" = "inv"."branch_id"
      JOIN "business"."products" "pr"
        ON "pr"."tenant_id" = "inv"."tenant_id" AND "pr"."id" = "inv"."product_id"
      JOIN "business"."units" "u"
        ON "u"."tenant_id" = "pr"."tenant_id" AND "u"."id" = "pr"."base_unit_id"
      LEFT JOIN "business"."categories" "cat"
        ON "cat"."tenant_id" = "pr"."tenant_id" AND "cat"."id" = "pr"."category_id"
      WHERE "inv"."tenant_id" = ${input.tenantId}::uuid
        AND "pr"."archived_at" IS NULL
        ${invBranch}
        ${catSql}
        ${lowStockSql}
        ${searchSql}
      ORDER BY ("inv"."quantity_on_hand" * "pr"."average_cost") DESC, "pr"."name" ASC, "br"."code" ASC
      LIMIT ${input.limit}
      OFFSET ${offset}
    `;

    const agg = aggRows[0];
    const totalItems = Number(agg?.cnt ?? 0n);

    return {
      currency: currencyInfo.defaultCurrency,
      currencyScale: currencyInfo.currencyScale,
      totalItems,
      summary: {
        totalSkus: totalItems,
        totalQuantityOnHand: formatBaseQuantity(agg?.total_qty.toString() ?? "0"),
        totalInventoryValue: roundMoney(agg?.total_value.toString() ?? "0", 2),
        lowStockCount: Number(agg?.low_stock_cnt ?? 0n),
      },
      rows: rows.map((row) => ({
        branchId: row.branch_id,
        branchCode: row.branch_code,
        branchName: row.branch_name,
        productId: row.product_id,
        sku: row.sku,
        productName: row.product_name,
        categoryName: row.category_name,
        baseUnitCode: row.base_unit_code,
        quantityOnHand: formatBaseQuantity(row.quantity_on_hand.toString()),
        reservedQuantity: formatBaseQuantity(row.reserved_quantity.toString()),
        averageCost: roundMoney(row.average_cost.toString(), 4),
        reorderLevel: formatBaseQuantity(row.reorder_level.toString()),
      })),
    };
  }

  async getOpenArInvoices(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly includeHistorical: boolean;
  }): Promise<readonly OpenArInvoiceRow[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const invBranch = buildBranchSql("i", input.branchFilter);
    const statusList = input.includeHistorical
      ? Prisma.sql`AND "i"."status" IN ('FINALIZED', 'MIGRATED')`
      : Prisma.sql`AND "i"."status" = 'FINALIZED'`;

    const rows = await tx.$queryRaw<
      Array<{
        customer_id: string;
        customer_code: string;
        customer_name: string;
        customer_phone: string | null;
        credit_limit: { toString(): string } | null;
        issued_at: Date;
        due_at: Date | null;
        outstanding_amount: { toString(): string };
      }>
    >`
      SELECT
        "c"."id" AS "customer_id",
        "c"."code" AS "customer_code",
        "c"."name" AS "customer_name",
        "c"."phone" AS "customer_phone",
        "c"."credit_limit",
        "i"."issued_at",
        "i"."due_at",
        "i"."outstanding_amount"
      FROM "business"."invoices" "i"
      JOIN "business"."customers" "c"
        ON "c"."tenant_id" = "i"."tenant_id" AND "c"."id" = "i"."customer_id"
      WHERE "i"."tenant_id" = ${input.tenantId}::uuid
        AND "i"."outstanding_amount" > 0
        ${statusList}
        ${invBranch}
      ORDER BY "i"."issued_at" ASC
    `;

    return rows.map((r) => ({
      customerId: r.customer_id,
      customerCode: r.customer_code,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      creditLimit: r.credit_limit ? roundMoney(r.credit_limit.toString(), 2) : null,
      issuedAt: r.issued_at,
      dueAt: r.due_at,
      outstandingAmount: roundMoney(r.outstanding_amount.toString(), 2),
    }));
  }

  async getOpenApPurchases(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<readonly OpenApPurchaseRow[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const purBranch = buildBranchSql("pu", input.branchFilter);

    const rows = await tx.$queryRaw<
      Array<{
        supplier_id: string;
        supplier_code: string;
        supplier_name: string;
        payment_terms_days: number;
        purchased_at: Date;
        due_at: Date | null;
        outstanding_amount: { toString(): string };
      }>
    >`
      SELECT
        "s"."id" AS "supplier_id",
        "s"."code" AS "supplier_code",
        "s"."name" AS "supplier_name",
        "s"."payment_terms_days",
        "pu"."purchased_at",
        "pu"."due_at",
        "pu"."outstanding_amount"
      FROM "business"."purchases" "pu"
      JOIN "business"."suppliers" "s"
        ON "s"."tenant_id" = "pu"."tenant_id" AND "s"."id" = "pu"."supplier_id"
      WHERE "pu"."tenant_id" = ${input.tenantId}::uuid
        AND "pu"."status" IN ('PARTIALLY_RECEIVED', 'RECEIVED')
        AND "pu"."outstanding_amount" > 0
        ${purBranch}
      ORDER BY "pu"."purchased_at" ASC
    `;

    return rows.map((r) => ({
      supplierId: r.supplier_id,
      supplierCode: r.supplier_code,
      supplierName: r.supplier_name,
      paymentTermsDays: r.payment_terms_days,
      purchasedAt: r.purchased_at,
      dueAt: r.due_at,
      outstandingAmount: roundMoney(r.outstanding_amount.toString(), 2),
    }));
  }

  async getOpenSupplierDues(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<readonly OpenSupplierDueRow[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const invBranch = buildBranchSql("si", input.branchFilter);
    const purBranch = buildBranchSql("pu", input.branchFilter);

    const [invoiceRows, unbilledPoRows] = await Promise.all([
      tx.$queryRaw<
        Array<{
          id: string;
          invoice_number: string;
          supplier_reference_no: string | null;
          purchase_id: string;
          purchase_number: string;
          branch_id: string;
          branch_code: string;
          branch_name: string;
          supplier_id: string;
          supplier_code: string;
          supplier_name: string;
          payment_terms_days: number;
          credit_term_days: number | null;
          invoice_date: Date;
          due_date: Date | null;
          total_amount: { toString(): string };
          outstanding_amount: { toString(): string };
        }>
      >`
        SELECT
          "si"."id",
          "si"."invoice_number",
          "si"."supplier_reference_no",
          "si"."purchase_id",
          "pu"."purchase_number",
          "si"."branch_id",
          "br"."code" AS "branch_code",
          "br"."name" AS "branch_name",
          "si"."supplier_id",
          "s"."code" AS "supplier_code",
          "s"."name" AS "supplier_name",
          "s"."payment_terms_days",
          "si"."credit_term_days",
          "si"."invoice_date",
          "si"."due_date",
          "si"."total_amount",
          "si"."outstanding_amount"
        FROM "business"."supplier_invoices" "si"
        JOIN "business"."purchases" "pu"
          ON "pu"."tenant_id" = "si"."tenant_id" AND "pu"."id" = "si"."purchase_id"
        JOIN "business"."branches" "br"
          ON "br"."tenant_id" = "si"."tenant_id" AND "br"."id" = "si"."branch_id"
        JOIN "business"."suppliers" "s"
          ON "s"."tenant_id" = "si"."tenant_id" AND "s"."id" = "si"."supplier_id"
        WHERE "si"."tenant_id" = ${input.tenantId}::uuid
          AND "si"."status" IN ('OPEN', 'PARTIALLY_PAID')
          AND "si"."outstanding_amount" > 0
          ${invBranch}
        ORDER BY COALESCE("si"."due_date", "si"."invoice_date") ASC, "si"."id" ASC
      `,
      tx.$queryRaw<
        Array<{
          id: string;
          purchase_number: string;
          branch_id: string;
          branch_code: string;
          branch_name: string;
          supplier_id: string;
          supplier_code: string;
          supplier_name: string;
          payment_terms_days: number;
          purchased_at: Date;
          due_at: Date | null;
          total_amount: { toString(): string };
          outstanding_amount: { toString(): string };
        }>
      >`
        SELECT
          "pu"."id",
          "pu"."purchase_number",
          "pu"."branch_id",
          "br"."code" AS "branch_code",
          "br"."name" AS "branch_name",
          "pu"."supplier_id",
          "s"."code" AS "supplier_code",
          "s"."name" AS "supplier_name",
          "s"."payment_terms_days",
          "pu"."purchased_at",
          "pu"."due_at",
          "pu"."total_amount",
          "pu"."outstanding_amount"
        FROM "business"."purchases" "pu"
        JOIN "business"."branches" "br"
          ON "br"."tenant_id" = "pu"."tenant_id" AND "br"."id" = "pu"."branch_id"
        JOIN "business"."suppliers" "s"
          ON "s"."tenant_id" = "pu"."tenant_id" AND "s"."id" = "pu"."supplier_id"
        WHERE "pu"."tenant_id" = ${input.tenantId}::uuid
          AND "pu"."status" IN ('PARTIALLY_RECEIVED', 'RECEIVED')
          AND "pu"."outstanding_amount" > 0
          ${purBranch}
          AND NOT EXISTS (
            SELECT 1
            FROM "business"."supplier_invoices" "si"
            WHERE "si"."tenant_id" = "pu"."tenant_id"
              AND "si"."purchase_id" = "pu"."id"
              AND "si"."status" <> 'VOIDED'
          )
        ORDER BY COALESCE("pu"."due_at", "pu"."purchased_at") ASC, "pu"."id" ASC
      `,
    ]);

    return [
      ...invoiceRows.map((row) => ({
        documentType: "SUPPLIER_INVOICE" as const,
        documentId: row.id,
        documentNumber: row.invoice_number,
        supplierReferenceNo: row.supplier_reference_no,
        purchaseId: row.purchase_id,
        purchaseNumber: row.purchase_number,
        branchId: row.branch_id,
        branchCode: row.branch_code,
        branchName: row.branch_name,
        supplierId: row.supplier_id,
        supplierCode: row.supplier_code,
        supplierName: row.supplier_name,
        paymentTermsDays: row.payment_terms_days,
        creditTermDays: row.credit_term_days,
        documentDate: row.invoice_date,
        dueDate: row.due_date,
        totalAmount: roundMoney(row.total_amount.toString(), 2),
        outstandingAmount: roundMoney(row.outstanding_amount.toString(), 2),
      })),
      ...unbilledPoRows.map((row) => ({
        documentType: "PURCHASE_ORDER" as const,
        documentId: row.id,
        documentNumber: row.purchase_number,
        supplierReferenceNo: null,
        purchaseId: row.id,
        purchaseNumber: row.purchase_number,
        branchId: row.branch_id,
        branchCode: row.branch_code,
        branchName: row.branch_name,
        supplierId: row.supplier_id,
        supplierCode: row.supplier_code,
        supplierName: row.supplier_name,
        paymentTermsDays: row.payment_terms_days,
        creditTermDays: row.payment_terms_days > 0 ? row.payment_terms_days : null,
        documentDate: row.purchased_at,
        dueDate: row.due_at,
        totalAmount: roundMoney(row.total_amount.toString(), 2),
        outstandingAmount: roundMoney(row.outstanding_amount.toString(), 2),
      })),
    ];
  }

  async getExpensesReportData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly categoryId?: string;
    readonly from: Date;
    readonly to: Date;
    readonly timezone: string;
  }): Promise<ExpensesReportQueryData> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyInfo = await this.getTenantCurrencyInfo(input.tenantId);
    const fromIso = input.from.toISOString();
    const toIso = input.to.toISOString();
    const expBranch = buildBranchSql("e", input.branchFilter);
    const catSql = input.categoryId
      ? Prisma.sql`AND "e"."category_id" = ${input.categoryId}::uuid`
      : Prisma.empty;

    const statusAgg = await tx.$queryRaw<
      Array<{ status: string; cnt: bigint; total_amount: { toString(): string } }>
    >`
      SELECT
        "e"."status"::text AS "status",
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("e"."amount"), 0) AS "total_amount"
      FROM "business"."expenses" "e"
      WHERE "e"."tenant_id" = ${input.tenantId}::uuid
        AND "e"."incurred_at" >= ${fromIso}::timestamptz
        AND "e"."incurred_at" <= ${toIso}::timestamptz
        ${expBranch}
        ${catSql}
      GROUP BY "e"."status"
    `;

    const catRows = await tx.$queryRaw<
      Array<{
        category_id: string;
        category_name: string;
        cnt: bigint;
        total_amount: { toString(): string };
      }>
    >`
      SELECT
        "ec"."id" AS "category_id",
        "ec"."name" AS "category_name",
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("e"."amount"), 0) AS "total_amount"
      FROM "business"."expenses" "e"
      JOIN "business"."expense_categories" "ec"
        ON "ec"."tenant_id" = "e"."tenant_id" AND "ec"."id" = "e"."category_id"
      WHERE "e"."tenant_id" = ${input.tenantId}::uuid
        AND "e"."status" = 'POSTED'
        AND "e"."incurred_at" >= ${fromIso}::timestamptz
        AND "e"."incurred_at" <= ${toIso}::timestamptz
        ${expBranch}
        ${catSql}
      GROUP BY "ec"."id", "ec"."name"
      ORDER BY "total_amount" DESC
    `;

    const branchRows = await tx.$queryRaw<
      Array<{
        branch_id: string;
        branch_code: string;
        branch_name: string;
        cnt: bigint;
        total_amount: { toString(): string };
      }>
    >`
      SELECT
        "br"."id" AS "branch_id",
        "br"."code" AS "branch_code",
        "br"."name" AS "branch_name",
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("e"."amount"), 0) AS "total_amount"
      FROM "business"."expenses" "e"
      JOIN "business"."branches" "br"
        ON "br"."tenant_id" = "e"."tenant_id" AND "br"."id" = "e"."branch_id"
      WHERE "e"."tenant_id" = ${input.tenantId}::uuid
        AND "e"."status" = 'POSTED'
        AND "e"."incurred_at" >= ${fromIso}::timestamptz
        AND "e"."incurred_at" <= ${toIso}::timestamptz
        ${expBranch}
        ${catSql}
      GROUP BY "br"."id", "br"."code", "br"."name"
      ORDER BY "total_amount" DESC
    `;

    const monthRows = await tx.$queryRaw<
      Array<{ month: string; cnt: bigint; total_amount: { toString(): string } }>
    >`
      SELECT
        to_char("e"."incurred_at" AT TIME ZONE ${input.timezone}, 'YYYY-MM') AS "month",
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("e"."amount"), 0) AS "total_amount"
      FROM "business"."expenses" "e"
      WHERE "e"."tenant_id" = ${input.tenantId}::uuid
        AND "e"."status" = 'POSTED'
        AND "e"."incurred_at" >= ${fromIso}::timestamptz
        AND "e"."incurred_at" <= ${toIso}::timestamptz
        ${expBranch}
        ${catSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `;

    let postedCount = 0;
    let totalAmount = "0.00";
    let voidedCount = 0;
    let voidedTotal = "0.00";
    for (const row of statusAgg) {
      if (row.status === "POSTED") {
        postedCount = Number(row.cnt);
        totalAmount = roundMoney(row.total_amount.toString(), 2);
      } else if (row.status === "VOIDED") {
        voidedCount = Number(row.cnt);
        voidedTotal = roundMoney(row.total_amount.toString(), 2);
      }
    }

    return {
      currency: currencyInfo.defaultCurrency,
      currencyScale: currencyInfo.currencyScale,
      postedCount,
      totalAmount,
      voidedCount,
      voidedTotal,
      byCategory: catRows.map((c) => ({
        categoryId: c.category_id,
        categoryName: c.category_name,
        expenseCount: Number(c.cnt),
        totalAmount: roundMoney(c.total_amount.toString(), 2),
      })),
      byBranch: branchRows.map((b) => ({
        branchId: b.branch_id,
        branchCode: b.branch_code,
        branchName: b.branch_name,
        expenseCount: Number(b.cnt),
        totalAmount: roundMoney(b.total_amount.toString(), 2),
      })),
      byMonth: monthRows.map((m) => ({
        month: m.month,
        expenseCount: Number(m.cnt),
        totalAmount: roundMoney(m.total_amount.toString(), 2),
      })),
    };
  }

  async getLoyaltyReportData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly asOf: Date;
  }): Promise<LoyaltyReportQueryData> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyInfo = await this.getTenantCurrencyInfo(input.tenantId);

    const activeProgram = await tx.loyaltyProgram.findFirst({
      where: { tenantId: input.tenantId, isActive: true },
      select: {
        id: true,
        name: true,
        pointsCurrencyRatio: true,
        expiryDays: true,
        allowNegativeClawback: true,
      },
    });

    const accAgg = await tx.$queryRaw<
      Array<{
        cnt: bigint;
        pos_bal: { toString(): string };
        neg_bal: { toString(): string };
        life_earned: { toString(): string };
        life_redeemed: { toString(): string };
      }>
    >`
      SELECT
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM(CASE WHEN "current_balance" > 0 THEN "current_balance" ELSE 0 END), 0) AS "pos_bal",
        COALESCE(SUM(CASE WHEN "current_balance" < 0 THEN "current_balance" ELSE 0 END), 0) AS "neg_bal",
        COALESCE(SUM("lifetime_earned"), 0) AS "life_earned",
        COALESCE(SUM("lifetime_redeemed"), 0) AS "life_redeemed"
      FROM "business"."loyalty_accounts"
      WHERE "tenant_id" = ${input.tenantId}::uuid
    `;

    const periodRows = await tx.$queryRaw<
      Array<{ tx_type: string; delta_sum: { toString(): string } }>
    >`
      SELECT
        "tx_type"::text AS "tx_type",
        COALESCE(SUM("points_delta"), 0) AS "delta_sum"
      FROM "business"."loyalty_transactions"
      WHERE "tenant_id" = ${input.tenantId}::uuid
        AND "created_at" >= ${input.from.toISOString()}::timestamptz
        AND "created_at" <= ${input.to.toISOString()}::timestamptz
      GROUP BY "tx_type"
    `;

    const plus30 = new Date(input.asOf.getTime() + 30 * 24 * 60 * 60 * 1000);
    const expRows = await tx.$queryRaw<Array<{ cnt: bigint; pts: { toString(): string } }>>`
      SELECT
        COUNT(*)::bigint AS "cnt",
        COALESCE(SUM("remaining_points"), 0) AS "pts"
      FROM "business"."loyalty_point_lots"
      WHERE "tenant_id" = ${input.tenantId}::uuid
        AND "remaining_points" > 0
        AND "expires_at" IS NOT NULL
        AND "expires_at" > ${input.asOf.toISOString()}::timestamptz
        AND "expires_at" <= ${plus30.toISOString()}::timestamptz
    `;

    const topAccountsRows = await tx.loyaltyAccount.findMany({
      where: { tenantId: input.tenantId },
      include: {
        customer: { select: { code: true, name: true } },
      },
      orderBy: [{ currentBalance: "desc" }, { updatedAt: "desc" }],
      take: 10,
    });

    const acc = accAgg[0];
    const exp = expRows[0];

    return {
      currency: currencyInfo.defaultCurrency,
      currencyScale: currencyInfo.currencyScale,
      activeProgram: activeProgram
        ? {
            id: activeProgram.id,
            name: activeProgram.name,
            pointsCurrencyRatio: roundMoney(activeProgram.pointsCurrencyRatio.toFixed(4), 4),
            expiryDays: activeProgram.expiryDays,
            allowNegativeClawback: activeProgram.allowNegativeClawback,
          }
        : null,
      totalAccounts: Number(acc?.cnt ?? 0n),
      totalPositivePoints: roundQuantity(acc?.pos_bal.toString() ?? "0", 4),
      totalNegativePoints: roundQuantity(acc?.neg_bal.toString() ?? "0", 4),
      totalLifetimeEarned: roundQuantity(acc?.life_earned.toString() ?? "0", 4),
      totalLifetimeRedeemed: roundQuantity(acc?.life_redeemed.toString() ?? "0", 4),
      periodByType: periodRows.map((p) => ({
        txType: p.tx_type,
        pointsDeltaSum: roundQuantity(p.delta_sum.toString(), 4),
      })),
      expiringSoonLotCount: Number(exp?.cnt ?? 0n),
      expiringSoonPoints: roundQuantity(exp?.pts.toString() ?? "0", 4),
      topAccounts: topAccountsRows.map((row) => ({
        customerId: row.customerId,
        customerCode: row.customer.code,
        customerName: row.customer.name,
        currentBalance: roundQuantity(row.currentBalance.toFixed(4), 4),
        lifetimeEarned: roundQuantity(row.lifetimeEarned.toFixed(4), 4),
        lifetimeRedeemed: roundQuantity(row.lifetimeRedeemed.toFixed(4), 4),
      })),
    };
  }

  async getOwnerDashboardData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly businessDate: string;
    readonly startUtc: Date;
    readonly endUtc: Date;
  }): Promise<OwnerDashboardQueryData> {
    const tx = this.unitOfWork.getActiveTransaction();
    const currencyInfo = await this.getTenantCurrencyInfo(input.tenantId);

    const startIso = input.startUtc.toISOString();
    const endIso = input.endUtc.toISOString();
    const invBranch = buildBranchSql("i", input.branchFilter);
    const payBranch = buildBranchSql("p", input.branchFilter);
    const srBranch = buildBranchSql("sr", input.branchFilter);
    const expBranch = buildBranchSql("e", input.branchFilter);
    const csBranch = buildBranchSql("cs", input.branchFilter);
    const dcBranch = buildBranchSql("dc", input.branchFilter);
    const invStockBranch = buildBranchSql("inv", input.branchFilter);
    const adjBranch = buildBranchSql("sa", input.branchFilter);
    const scBranch = buildBranchSql("sc", input.branchFilter);
    const puBranch = buildBranchSql("pu", input.branchFilter);

    const [
      activeBranchCount,
      invAgg,
      checkoutPayRows,
      collectionRows,
      refundRows,
      expenseRows,
      sessionRows,
      closingRows,
      inventoryAgg,
      adjAgg,
      stockCountAgg,
      arAgg,
      pendingPoAgg,
    ] = await Promise.all([
      tx.branch.count({
        where: {
          tenantId: input.tenantId,
          isActive: true,
          ...(input.branchFilter.branchId
            ? { id: input.branchFilter.branchId }
            : input.branchFilter.allowedBranchIds
              ? { id: { in: [...input.branchFilter.allowedBranchIds] } }
              : {}),
        },
      }),
      tx.$queryRaw<
        Array<{
          cnt: bigint;
          sales_total: { toString(): string };
          credit_total: { toString(): string };
        }>
      >`
        SELECT
          COUNT(*)::bigint AS "cnt",
          COALESCE(SUM("i"."grand_total"), 0) AS "sales_total",
          COALESCE(SUM(
            GREATEST(
              "i"."grand_total" - COALESCE((
                SELECT SUM("pa"."allocated_amount")
                FROM "business"."payment_allocations" "pa"
                JOIN "business"."payments" "p"
                  ON "p"."tenant_id" = "pa"."tenant_id"
                 AND "p"."id" = "pa"."payment_id"
                WHERE "pa"."tenant_id" = "i"."tenant_id"
                  AND "pa"."invoice_id" = "i"."id"
                  AND "pa"."reversed_at" IS NULL
                  AND "p"."status" = 'POSTED'::"business"."PaymentStatus"
                  AND "p"."source" = 'CHECKOUT'::"business"."PaymentSource"
              ), 0),
              0
            )
          ), 0) AS "credit_total"
        FROM "business"."invoices" "i"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."source_type" = 'LIVE_SALE'
          AND "i"."status" = 'FINALIZED'
          AND "i"."issued_at" >= ${startIso}::timestamptz
          AND "i"."issued_at" <= ${endIso}::timestamptz
          ${invBranch}
      `,
      tx.$queryRaw<Array<{ payment_method: string; total_amount: { toString(): string } }>>`
        SELECT
          "p"."payment_method"::text AS "payment_method",
          COALESCE(SUM("pa"."allocated_amount"), 0) AS "total_amount"
        FROM "business"."payment_allocations" "pa"
        JOIN "business"."payments" "p"
          ON "p"."tenant_id" = "pa"."tenant_id" AND "p"."id" = "pa"."payment_id"
        JOIN "business"."invoices" "i"
          ON "i"."tenant_id" = "pa"."tenant_id" AND "i"."id" = "pa"."invoice_id"
        WHERE "pa"."tenant_id" = ${input.tenantId}::uuid
          AND "pa"."reversed_at" IS NULL
          AND "p"."status" = 'POSTED'
          AND "p"."source" = 'CHECKOUT'
          AND "i"."source_type" = 'LIVE_SALE'
          AND "i"."status" = 'FINALIZED'
          AND "i"."issued_at" >= ${startIso}::timestamptz
          AND "i"."issued_at" <= ${endIso}::timestamptz
          ${invBranch}
        GROUP BY "p"."payment_method"
      `,
      tx.$queryRaw<Array<{ collections_total: { toString(): string } }>>`
        SELECT COALESCE(SUM("p"."amount"), 0) AS "collections_total"
        FROM "business"."payments" "p"
        WHERE "p"."tenant_id" = ${input.tenantId}::uuid
          AND "p"."status" = 'POSTED'
          AND "p"."source" = 'COLLECTION'
          AND "p"."paid_at" >= ${startIso}::timestamptz
          AND "p"."paid_at" <= ${endIso}::timestamptz
          ${payBranch}
      `,
      tx.$queryRaw<Array<{ refunds_total: { toString(): string } }>>`
        SELECT COALESCE(SUM("sr"."total_refund_amount"), 0) AS "refunds_total"
        FROM "business"."sales_returns" "sr"
        WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
          AND "sr"."created_at" >= ${startIso}::timestamptz
          AND "sr"."created_at" <= ${endIso}::timestamptz
          ${srBranch}
      `,
      tx.$queryRaw<
        Array<{ total_expenses: { toString(): string }; cash_expenses: { toString(): string } }>
      >`
        SELECT
          COALESCE(SUM("e"."amount"), 0) AS "total_expenses",
          COALESCE(SUM(CASE WHEN "e"."payment_method" = 'CASH' THEN "e"."amount" ELSE 0 END), 0) AS "cash_expenses"
        FROM "business"."expenses" "e"
        WHERE "e"."tenant_id" = ${input.tenantId}::uuid
          AND "e"."status" = 'POSTED'
          AND "e"."incurred_at" >= ${startIso}::timestamptz
          AND "e"."incurred_at" <= ${endIso}::timestamptz
          ${expBranch}
      `,
      tx.$queryRaw<
        Array<{
          id: string;
          session_number: string;
          branch_name: string;
          drawer_code: string;
          drawer_name: string;
          cashier_user_id: string;
          status: string;
          opening_float: { toString(): string };
          expected_closing_cash: { toString(): string } | null;
          actual_closing_cash: { toString(): string } | null;
          cash_variance: { toString(): string } | null;
          handover_difference: { toString(): string } | null;
          variance_reason: string | null;
          opened_at: Date;
          closed_at: Date | null;
        }>
      >`
        SELECT
          "cs"."id",
          "cs"."session_number",
          "br"."name" AS "branch_name",
          "cd"."code" AS "drawer_code",
          "cd"."name" AS "drawer_name",
          "cs"."cashier_user_id",
          "cs"."status"::text AS "status",
          "cs"."opening_float",
          "cs"."expected_closing_cash",
          "cs"."actual_closing_cash",
          "cs"."cash_variance",
          "cs"."handover_difference",
          "cs"."variance_reason",
          "cs"."opened_at",
          "cs"."closed_at"
        FROM "business"."cashier_sessions" "cs"
        JOIN "business"."branches" "br"
          ON "br"."tenant_id" = "cs"."tenant_id" AND "br"."id" = "cs"."branch_id"
        JOIN "business"."cash_drawers" "cd"
          ON "cd"."tenant_id" = "cs"."tenant_id" AND "cd"."id" = "cs"."cash_drawer_id"
        WHERE "cs"."tenant_id" = ${input.tenantId}::uuid
          AND "cs"."business_date" = ${input.businessDate}::date
          ${csBranch}
        ORDER BY "cs"."opened_at" ASC
      `,
      tx.$queryRaw<
        Array<{
          id: string;
          branch_id: string;
          branch_name: string;
          closing_number: string;
          status: string;
          cash_variance: { toString(): string };
        }>
      >`
        SELECT
          "dc"."id",
          "dc"."branch_id",
          "br"."name" AS "branch_name",
          "dc"."closing_number",
          "dc"."status"::text AS "status",
          "dc"."cash_variance"
        FROM "business"."daily_closings" "dc"
        JOIN "business"."branches" "br"
          ON "br"."tenant_id" = "dc"."tenant_id" AND "br"."id" = "dc"."branch_id"
        WHERE "dc"."tenant_id" = ${input.tenantId}::uuid
          AND "dc"."business_date" = ${input.businessDate}::date
          ${dcBranch}
        ORDER BY "br"."name" ASC
      `,
      tx.$queryRaw<
        Array<{
          total_skus: bigint;
          total_value: { toString(): string };
          low_stock_cnt: bigint;
          out_of_stock_cnt: bigint;
        }>
      >`
        SELECT
          COUNT(*)::bigint AS "total_skus",
          COALESCE(SUM("inv"."quantity_on_hand" * "pr"."average_cost"), 0) AS "total_value",
          COUNT(*) FILTER (
            WHERE "pr"."reorder_level" > 0
              AND "inv"."quantity_on_hand" > 0
              AND "inv"."quantity_on_hand" <= "pr"."reorder_level"
          )::bigint AS "low_stock_cnt",
          COUNT(*) FILTER (WHERE "inv"."quantity_on_hand" <= 0)::bigint AS "out_of_stock_cnt"
        FROM "business"."inventory" "inv"
        JOIN "business"."products" "pr"
          ON "pr"."tenant_id" = "inv"."tenant_id" AND "pr"."id" = "inv"."product_id"
        WHERE "inv"."tenant_id" = ${input.tenantId}::uuid
          AND "pr"."archived_at" IS NULL
          AND "pr"."is_active" = true
          ${invStockBranch}
      `,
      tx.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*)::bigint AS "cnt"
        FROM "business"."stock_adjustments" "sa"
        WHERE "sa"."tenant_id" = ${input.tenantId}::uuid
          AND "sa"."status" = 'PENDING_APPROVAL'
          ${adjBranch}
      `,
      tx.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*)::bigint AS "cnt"
        FROM "business"."stock_counts" "sc"
        WHERE "sc"."tenant_id" = ${input.tenantId}::uuid
          AND "sc"."status" IN ('IN_PROGRESS', 'SUBMITTED')
          ${scBranch}
      `,
      tx.$queryRaw<
        Array<{
          total_ar: { toString(): string };
          overdue_ar: { toString(): string };
          overdue_cnt: bigint;
        }>
      >`
        SELECT
          COALESCE(SUM("i"."outstanding_amount"), 0) AS "total_ar",
          COALESCE(SUM(CASE WHEN "i"."due_at" IS NOT NULL AND "i"."due_at" < ${startIso}::timestamptz THEN "i"."outstanding_amount" ELSE 0 END), 0) AS "overdue_ar",
          COUNT(*) FILTER (
            WHERE "i"."due_at" IS NOT NULL
              AND "i"."due_at" < ${startIso}::timestamptz
              AND "i"."outstanding_amount" > 0
          )::bigint AS "overdue_cnt"
        FROM "business"."invoices" "i"
        WHERE "i"."tenant_id" = ${input.tenantId}::uuid
          AND "i"."status" IN ('FINALIZED', 'MIGRATED')
          AND "i"."outstanding_amount" > 0
          ${invBranch}
      `,
      tx.$queryRaw<Array<{ cnt: bigint }>>`
        SELECT COUNT(*)::bigint AS "cnt"
        FROM "business"."purchases" "pu"
        WHERE "pu"."tenant_id" = ${input.tenantId}::uuid
          AND "pu"."status" = 'DRAFT'
          AND "pu"."approved_at" IS NULL
          ${puBranch}
      `,
    ]);

    const cashierUserIds = [...new Set(sessionRows.map((s) => s.cashier_user_id))];
    const userMap = new Map<string, string>();
    if (cashierUserIds.length > 0) {
      const users = await this.unitOfWork.getPlatformClient().user.findMany({
        where: { id: { in: cashierUserIds } },
        select: { id: true, fullName: true },
      });
      for (const user of users) {
        userMap.set(user.id, user.fullName);
      }
    }

    let cashSales = "0.00";
    let mmqrSales = "0.00";
    let kpaySales = "0.00";
    let otherSales = "0.00";
    for (const row of checkoutPayRows) {
      const amt = roundMoney(row.total_amount.toString(), 2);
      if (row.payment_method === "CASH") {
        cashSales = addMoney(cashSales, amt, 2);
      } else if (row.payment_method === "MMQR") {
        mmqrSales = addMoney(mmqrSales, amt, 2);
      } else if (row.payment_method === "KPAY") {
        kpaySales = addMoney(kpaySales, amt, 2);
      } else {
        otherSales = addMoney(otherSales, amt, 2);
      }
    }

    const invRow = invAgg[0];
    const colRow = collectionRows[0];
    const refRow = refundRows[0];
    const expRow = expenseRows[0];
    const stockRow = inventoryAgg[0];
    const arRow = arAgg[0];

    return {
      currency: currencyInfo.defaultCurrency,
      currencyScale: currencyInfo.currencyScale,
      timezone: "Asia/Yangon",
      businessDate: input.businessDate,
      activeBranchCount,
      salesSummary: {
        invoiceCount: Number(invRow?.cnt ?? 0n),
        totalSales: roundMoney(invRow?.sales_total.toString() ?? "0", 2),
        creditSales: roundMoney(invRow?.credit_total.toString() ?? "0", 2),
        cashSales,
        mmqrSales,
        kpaySales,
        otherSales,
        refundsTotal: roundMoney(refRow?.refunds_total.toString() ?? "0", 2),
        customerCollectionsTotal: roundMoney(colRow?.collections_total.toString() ?? "0", 2),
        expensesTotal: roundMoney(expRow?.total_expenses.toString() ?? "0", 2),
        cashExpensesTotal: roundMoney(expRow?.cash_expenses.toString() ?? "0", 2),
      },
      sessions: sessionRows.map((s) => ({
        sessionId: s.id,
        sessionNumber: s.session_number,
        branchName: s.branch_name,
        drawerCode: s.drawer_code,
        drawerName: s.drawer_name,
        cashierUserId: s.cashier_user_id,
        cashierName: userMap.get(s.cashier_user_id) ?? null,
        status: s.status,
        openingFloat: roundMoney(s.opening_float.toString(), 2),
        expectedClosingCash:
          s.expected_closing_cash !== null
            ? roundMoney(s.expected_closing_cash.toString(), 2)
            : null,
        actualClosingCash:
          s.actual_closing_cash !== null ? roundMoney(s.actual_closing_cash.toString(), 2) : null,
        cashVariance: s.cash_variance !== null ? roundMoney(s.cash_variance.toString(), 2) : null,
        handoverDifference:
          s.handover_difference !== null ? roundMoney(s.handover_difference.toString(), 2) : null,
        varianceReason: s.variance_reason,
        openedAt: s.opened_at,
        closedAt: s.closed_at,
      })),
      dailyClosings: closingRows.map((c) => ({
        id: c.id,
        branchId: c.branch_id,
        branchName: c.branch_name,
        closingNumber: c.closing_number,
        status: c.status,
        cashVariance: roundMoney(c.cash_variance.toString(), 2),
      })),
      inventory: {
        totalSkus: Number(stockRow?.total_skus ?? 0n),
        totalWacValue: roundMoney(stockRow?.total_value.toString() ?? "0", 2),
        lowStockCount: Number(stockRow?.low_stock_cnt ?? 0n),
        outOfStockCount: Number(stockRow?.out_of_stock_cnt ?? 0n),
        pendingAdjustmentCount: Number(adjAgg[0]?.cnt ?? 0n),
        openStockCountCount: Number(stockCountAgg[0]?.cnt ?? 0n),
      },
      receivables: {
        totalOpenAr: roundMoney(arRow?.total_ar.toString() ?? "0", 2),
        overdueArTotal: roundMoney(arRow?.overdue_ar.toString() ?? "0", 2),
        overdueInvoiceCount: Number(arRow?.overdue_cnt ?? 0n),
      },
      pendingPurchaseApprovalsCount: Number(pendingPoAgg[0]?.cnt ?? 0n),
    };
  }
}
