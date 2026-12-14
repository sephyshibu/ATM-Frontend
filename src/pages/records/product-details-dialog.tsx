import { Barcode, CalendarPlus, Info, Layers, MessageSquareText, Pencil, Shapes, Store, Tags } from "lucide-react"

import { ProductAvatar } from "@/components/common/brand-avatar"
import { Chip } from "@/components/common/chip"
import { PROFILE_BANNER_LIGHT } from "@/components/common/profile-banner"
import { MUTED } from "@/components/common/tones"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { dateLabel } from "@/lib/format"
import { optionLabel } from "@/lib/records"
import type { BrandDetail, Product, RecordOptions } from "@/lib/types"

import { CustomFieldRows, fieldsFor } from "./custom-fields"
import { Row } from "./shared"
import { TagChips } from "./tags"

/** Everything about a product, read-only, in the same profile-card style as a person's details.
 *  Opened by clicking the product on a brand page. Edit hands over to the usual product form. */
export function ProductDetailsDialog({
  product: p,
  brand,
  options: o,
  onClose,
  onEdit,
}: {
  product: Product | null
  brand: BrandDetail
  options?: RecordOptions
  onClose: () => void
  /** Missing when the product can't be edited. */
  onEdit?: (p: Product) => void
}) {
  // A product with no category of its own uses the brand's.
  const inherited = !!p && !p.categoryCode
  const category = p ? (p.categoryCode ?? brand.categoryCode) : null
  const subCategory = p ? (p.categoryCode ? p.subCategoryCode : brand.subCategoryCode) : null

  return (
    <Dialog open={!!p} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[480px]">
        {p && (
          <>
            <div aria-hidden className="h-20 shrink-0" style={{ background: PROFILE_BANNER_LIGHT }} />
            <div className="-mt-8 px-5">
              <ProductAvatar id={p.id} className="size-16 rounded-2xl ring-4 ring-background [&_svg]:size-7" />
            </div>
            <div className="flex min-w-0 flex-col px-5 pt-2 pb-4">
              <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
                <span className="truncate">{p.name}</span>
                {p.archived && <Chip tone={MUTED}>Archived</Chip>}
              </DialogTitle>
              <DialogDescription className="truncate text-sm">{[p.sku, brand.name].filter(Boolean).join(" · ")}</DialogDescription>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto border-t px-5 py-3">
              <dl className="text-sm">
                <Row label="Brand" icon={Store}>{brand.name}</Row>
                <Row label="SKU or code" icon={Barcode}>{p.sku}</Row>
                <Row label="Category" icon={Shapes}>
                  {category && (
                    <span>
                      {optionLabel(o, "category", category)}
                      {inherited && <span className="text-muted-foreground"> · same as the brand</span>}
                    </span>
                  )}
                </Row>
                <Row label="Sub-category" icon={Layers}>{subCategory && optionLabel(o, "sub_category", subCategory)}</Row>
                <Row label="Tags" icon={Tags}>{p.tags.length > 0 && <TagChips tags={p.tags} />}</Row>
                <Row label="Description" icon={Info}>{p.description && <span className="whitespace-pre-wrap">{p.description}</span>}</Row>
                <CustomFieldRows fields={fieldsFor(o, "product", p.custom)} values={p.custom} icon={MessageSquareText} />
                <Row label="Added" icon={CalendarPlus}>{`${dateLabel(p.createdAt)} · ${p.source === "manual" ? "by hand" : p.source}`}</Row>
              </dl>
            </div>

            <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3">
              <Button variant="ghost" size="sm" onClick={onClose}>
                Close
              </Button>
              {onEdit && !p.archived && (
                <Button size="sm" onClick={() => onEdit(p)}>
                  <Pencil /> Edit
                </Button>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
