// What happens when a line is tapped, on the Packing tab or on an occasion: the
// trip item sheet, from it Save to masterfile for one-off lines (rule 12), and
// after a category change the Masterfile question (rule 22). Kept in one place
// so both screens behave the same.
import { useState } from 'react';
import { db } from '../db/db';
import type { Bag, Category, MasterItem, Tag, Trip, TripItem } from '../db/types';
import { choosableCategories } from '../masterfile/categoryManagement';
import { moveMasterItemToCategoryInDb } from '../masterfile/store';
import { selectableTags } from '../masterfile/tagManagement';
import { saveToMasterfileDraft } from '../rules/addToTrip';
import { liveContext } from '../rules/context';
import { describeMasterfileMoved } from '../trips/format';
import { masterItemToOffer, saveOneOffToMasterfile } from '../trips/itemStore';
import { ItemEditor } from './ItemEditor';
import { MasterfileQuestionSheet } from './MasterfileQuestionSheet';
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
  // Rule 25: the name Save to masterfile starts with, as the sheet had it when Save to masterfile was tapped.
  const [saveName, setSaveName] = useState(item.name);
  // Rule 22: set after a category change, when the master item could move too.
  const [asking, setAsking] = useState<{ master: MasterItem; categoryId: string } | null>(null);
  // Save to masterfile offers only categories that are not archived (rule 20).
  const choosable = choosableCategories(categories);

  if (asking) {
    const categoryName = categories.find((c) => c.id === asking.categoryId)?.name ?? 'the new category';
    return (
      <MasterfileQuestionSheet
        itemName={item.name}
        categoryName={categoryName}
        onYes={async () => {
          await moveMasterItemToCategoryInDb(db, asking.master.id, asking.categoryId, new Date().toISOString());
          onNotice(describeMasterfileMoved(item.name, categoryName));
          onClose();
        }}
        onNo={onClose}
      />
    );
  }

  if (step === 'save') {
    return (
      <ItemEditor
        item={null}
        categories={choosable}
        tags={selectableTags([...tags])}
        defaultCategoryId={item.categoryId}
        initialDraft={saveToMasterfileDraft(item, saveName, choosable.map((c) => c.id))}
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
      categories={categories}
      occasionLabel={occasionLabel}
      onSaved={async (changedCategoryId) => {
        // The line is saved by now. The question is only asked after a category change (rule 22).
        if (changedCategoryId === null) {
          onClose();
          return;
        }
        try {
          const master = await masterItemToOffer(db, item.id, changedCategoryId);
          if (master) {
            setAsking({ master, categoryId: changedCategoryId });
            return;
          }
        } catch {
          // The line is saved. If the masterfile cannot be read just now, it is left as it is.
          onNotice('Saved. The Masterfile was left as it is.');
        }
        onClose();
      }}
      onSaveToMasterfile={
        item.masterItemId === null
          ? (name) => {
              setSaveName(name);
              setStep('save');
            }
          : undefined
      }
      onRemoved={(name) => {
        // Every removed line can come back through Add to trip, whatever kind it is (rule 19).
        onNotice(`Removed “${name}”. Add to trip brings it back.`);
        onClose();
      }}
      onClose={onClose}
    />
  );
}
