import { Archive, ArchiveRestore, ChevronRight, FileSpreadsheet, Pencil, Plus } from "lucide-react"
import { useState } from "react"

import { EmptyState } from "@/components/common/empty-state"
import { ProductAvatar } from "@/components/common/brand-avatar"
import { Chip } from "@/components/common/chip"
import { MoreMenu } from "@/components/common/more-menu"
import { MUTED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { optionLabel } from "@/lib/records"
import { cn } from "@/lib/utils"
import { useSession } from "@/lib/session"
import type { BrandDetail, Product, RecordOptions } from "@/lib/types"

import { attempt } from "../settings/shared"
import { ImportWizard } from "./import-wizard"
import { ProductDialog } from "./product-dialog"
import { ProductDetailsDialog } from "./product-details-dialog"
import { ArchivePanel, Card, CardSearch, matches, ShowMore, useListPaging } from "./shared"

// A brand's products: organisation › brand › products. Each can be edited, tagged, archived and restored.

export function ProductsCard({ brand, options, onChanged }: { brand: BrandDetail; options?: RecordOptions; onChanged: () => void }) {
  const { can } = useSession()
  const [editing, setEditing] = useState<Product | "new" | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const [importing, setImporting] = useState(false)
  const [viewing, setViewing] = useState<Product | null>(null)
  /** Ten at a time with "Show more"; search by name, SKU, category, sub-category or tag. */
  const paging = useListPaging()
  const editable = can("records.edit") && !brand.archived
  const active = brand.products.filter((p) => !p.archived)
  const listed = showArchived ? brand.products : active
  const { visible, left, searching } = paging.apply(listed, (p, q) => {
    const c = p.categoryCode ? { main: p.categoryCode, sub: p.subCategoryCode } : { main: brand.categoryCode, sub: brand.subCategoryCode }
    return matches(q, p.name, p.sku, c.main && optionLabel(options, "category", c.main), c.sub && optionLabel(options, "sub_category", c.sub), ...p.tags.map((t) => t.label))
  })
  const archivedCount = brand.products.length - active.length
  // A product with no category of its own uses the brand's.
  const categoryOf = (p: Product) => (p.categoryCode ? { main: p.categoryCode, sub: p.subCategoryCode } : { main: brand.categoryCode, sub: brand.subCategoryCode })

  return (
    <Card
      title="Products" count={active.length}
      action={
        <div className="flex items-center gap-2">
          {archivedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setShowArchived((v) => !v)
                paging.reset()
              }} className="text-xs text-primary hover:underline">
              {showArchived ? "Hide archived" : `Show archived (${archivedCount})`}
            </button>
          )}
          {can("kb.import") && !brand.archived && (
            <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
              <FileSpreadsheet /> Import
            </Button>
          )}
          {editable && (
            <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
              <Plus /> Add product
            </Button>
          )}
        </div>
      }
    >
      {listed.length > 0 && <CardSearch value={paging.query} onChange={paging.setQuery} placeholder="Search products by name, SKU, category or tag" />}
      {visible.length ? (
        <ul className="-my-2 divide-y">
          {visible.map((p) => (
            <li key={p.id} className={cn("group/product relative -mx-2 flex items-center gap-3 rounded-lg px-2 py-3 transition-colors hover:bg-muted/60", p.archived && "opacity-70")}>
              {/* The whole row opens the product's details; the menu sits on top of it. */}
              <button type="button" onClick={() => setViewing(p)} aria-label={`Open ${p.name}`} className="absolute inset-0 rounded-lg focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" />
              <ProductAvatar id={p.id} size="md" />
              <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-x-6">
                <span className="flex min-w-0 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-semibold">{p.name}</span>
                    {p.archived && <Chip tone={MUTED}>Archived</Chip>}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{p.sku ?? "No SKU"}</span>
                </span>
                {(() => {
                  const c = categoryOf(p)
                  return c.main ? (
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium" title={p.categoryCode ? undefined : "Same as the brand"}>
                        {optionLabel(options, "category", c.main)}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">{c.sub ? optionLabel(options, "sub_category", c.sub) : "—"}</span>
                    </span>
                  ) : (
                    <span className="text-sm text-muted-foreground">No category</span>
                  )
                })()}
              </div>
              <span className="relative z-10">
              {(editable || (can("records.archive") && !brand.archived)) && (
              <MoreMenu
                label={`More options for ${p.name}`}
                actions={[
                  editable && !p.archived && { label: "Edit", icon: Pencil, onSelect: () => setEditing(p) },
                  can("records.archive") &&
                    !brand.archived &&
                    (p.archived
                      ? {
                          label: "Restore",
                          icon: ArchiveRestore,
                          onSelect: async () => {
                            if (await attempt(() => api.post(`/records/products/${p.id}/restore`), `${p.name} restored.`)) onChanged()
                          },
                        }
                      : {
                          label: "Archive",
                          icon: Archive,
                          destructive: true,
                          separator: true,
                          panel: (close) => (
                            <ArchivePanel
                              what={p.name}
                              reasons={options?.lists.archive_reason ?? []}
                              close={close}
                              onConfirm={async (reasonCode, reason) => {
                                if (await attempt(() => api.post(`/records/products/${p.id}/archive`, { reasonCode, reason }), `${p.name} archived.`)) onChanged()
                              }}
                            />
                          ),
                        }),
                ]}
              />
              )}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover/product:translate-x-0.5 group-hover/product:text-foreground motion-reduce:transition-none" />
            </li>
          ))}
        </ul>
      ) : null}
      <ShowMore left={left} onMore={paging.more} />
      {visible.length ? null : searching ? (
        <EmptyState size="sm" art="search" bordered={false}>
          No products match “{paging.query.trim()}”.
        </EmptyState>
      ) : (
        <EmptyState size="sm" bordered={false}>No products yet.{editable ? " Add what the brand sells, e.g. face wash, body wash, or import a list from Excel." : ""}</EmptyState>
      )}
      <ImportWizard open={importing} kind="products" brand={brand} onClose={() => setImporting(false)} onImported={onChanged} />
      <ProductDetailsDialog
        product={viewing}
        brand={brand}
        options={options}
        onClose={() => setViewing(null)}
        onEdit={
          editable
            ? (p) => {
                setViewing(null)
                setEditing(p)
              }
            : undefined
        }
      />
      <ProductDialog
        open={editing !== null}
        brand={brand}
        product={editing === "new" || editing === null ? undefined : editing}
        options={options}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null)
          onChanged()
        }}
      />
    </Card>
  )
}
