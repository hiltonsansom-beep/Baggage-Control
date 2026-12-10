// What happens when a line is tapped, on the Packing tab or on an occasion: the
// trip item sheet, and from it Save to masterfile for one-off lines (rule 12).
// Kept in one place so both screens behave the same.
import { useState } from 'react';
import { db } from '../db/db';
import type { Bag, Category, Tag, Trip, TripItem } from '../db/types';
import { emptyDraft } from '../masterfile/edit';
import { selectableTags } from '../masterfile/tagManagement';
import { isLive, liveContext } from '../rules/context';
import { saveOneOffToMasterfile } from '../trips/itemStore';
import { ItemEditor } from './ItemEditor';
import { TripItemSheet } from './TripItemSheet';

export function ItemSheetFlow({
  item,
  trip,
  bags,
  categories,
  tags,
  occasionLabel,
  onNotice,
  onClose,
}: {
  item: TripItem;
  trip: Pick<Trip, 'flying'>;
  /** The trip's live bags, in order. */
  bags: readonly Bag[];
  categories: readonly Category[];
  tags: readonly Tag[];
  /** For an occasion item: the occasion's name and date. */
  occasionLabel?: string;
  /** A message for the screen underneath, such as "Removed ...". */
  onNotice: (text: string) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<'item' | 'save'>('item');
  const liveCategories = categories.filter(isLive).sort((a, b) => a.order - b.order);
  const categoryName = liveCategories.find((c) => c.id === item.categoryId)?.name ?? 'No category';

  if (step === 'save') {
    return (
      <ItemEditor
        item={null}
        categories={liveCategories}
        tags={selectableTags([...tags])}
        defaultCategoryId={item.categoryId}
        initialDraft={{
          ...emptyDraft(liveCategories.some((c) => c.id === item.categoryId) ? item.categoryId : (liveCategories[0]?.id ?? '')),
          name: item.name,
        }}
        title="Save to masterfile"
        submitLabel="Save to masterfile"
        onSave={async (draft) => {
          await saveOneOffToMasterfile(db, item.id, draft, liveContext());
          onNotice(`Saved “${draft.name.trim()}” to the masterfile.`);
          onClose();
        }}
        onClose={() => setStep('item')}
      />
    );
  }

  return (
    <TripItemSheet
      item={item}
      trip={trip}
      bags={bags}
      categoryName={categoryName}
      occasionLabel={occasionLabel}
      onSaveToMasterfile={item.masterItemId === null ? () => setStep('save') : undefined}
      onRemoved={(name) => {
        // Every removed line can come back through Add to trip, whatever kind it is (rule 19).
        onNotice(`Removed “${name}”. Add to trip brings it back.`);
        onClose();
      }}
      onClose={onClose}
    />
  );
}
