// New trip and Edit trip (SPEC.md, Screens).
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { FlyingOfferSheet } from '../components/FlyingOfferSheet';
import { ScreenHeader } from '../components/ScreenHeader';
import { TripForm } from '../components/TripForm';
import { db } from '../db/db';
import { liveContext } from '../rules/context';
import { todayLocal } from '../rules/dates';
import { describeFlyingOffer, type FlyingOffer } from '../rules/flyingBags';
import { draftFromTrip, emptyTripDraft } from '../trips/draft';
import { addFlyingBags, offerAfterSave, removeFlyingBags } from '../trips/bagStore';
import { describeTripChange } from '../trips/format';
import { createTrip, editTrip } from '../trips/store';
import { isSystemTag } from '../masterfile/tagManagement';
import type { TripsRoute } from './tripsRoute';

async function loadFormData(tripId: string | null) {
  const [tags, trip] = await Promise.all([db.tags.toArray(), tripId ? db.trips.get(tripId) : undefined]);
  return { tags: tags.filter((t) => t.deletedAt === null && !isSystemTag(t)), trip: trip && trip.deletedAt === null ? trip : null };
}

export function NewTripScreen({ go }: { go: (route: TripsRoute) => void }) {
  const data = useLiveQuery(() => loadFormData(null), []);
  if (!data) return null;
  const activityTags = data.tags.filter((t) => !t.archived).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <ScreenHeader>
        <button type="button" className="button secondary back" onClick={() => go({ name: 'list' })}>
          Back to trips
        </button>
        <h1>New trip</h1>
      </ScreenHeader>
      <TripForm
        initial={emptyTripDraft(todayLocal())}
        tags={activityTags}
        carriedTagIds={[]}
        submitLabel="Create trip"
        hint="Items and tasks tagged with the activities you pick, and untagged ones, are packed in for you."
        onCancel={() => go({ name: 'list' })}
        onSubmit={async (draft) => {
          const { trip } = await createTrip(db, draft, liveContext());
          go({ name: 'trip', id: trip.id, tab: 'packing' });
        }}
      />
    </>
  );
}

export function EditTripScreen({ tripId, go }: { tripId: string; go: (route: TripsRoute) => void }) {
  const data = useLiveQuery(() => loadFormData(tripId), [tripId]);
  // Rule 15: after saving with the flying switch changed, the offer waits here for an answer.
  const [pending, setPending] = useState<{ message: string; offer: FlyingOffer } | null>(null);
  if (!data) return null;
  if (!data.trip) {
    return (
      <>
        <ScreenHeader>
          <h1>Edit trip</h1>
        </ScreenHeader>
        <div className="card stack">
          <p className="muted">This trip is no longer here.</p>
          <button type="button" className="button primary" onClick={() => go({ name: 'list' })}>
            Back to trips
          </button>
        </div>
      </>
    );
  }
  const trip = data.trip;
  const activityTags = data.tags.filter((t) => !t.archived).sort((a, b) => a.name.localeCompare(b.name));
  const known = new Set(activityTags.map((t) => t.id));
  const carried = draftFromTrip(trip).activeTagIds.filter((id) => !known.has(id));
  return (
    <>
      <ScreenHeader>
        <button type="button" className="button secondary back" onClick={() => go({ name: 'trip', id: tripId, tab: 'packing' })}>
          Back to trip
        </button>
        <h1>Edit trip</h1>
      </ScreenHeader>
      <TripForm
        initial={draftFromTrip(trip)}
        tags={activityTags}
        carriedTagIds={carried}
        submitLabel="Save changes"
        hint="Switching an activity or a switch on adds its items and tasks. Switching one off removes them, unless you have already ticked or changed them. Changing the dates does not move occasions. If you change the Flying switch, you will be asked whether to add or remove the cabin bag and suitcase."
        onCancel={() => go({ name: 'trip', id: tripId, tab: 'packing' })}
        onSubmit={async (draft) => {
          const flyingBefore = trip.flying;
          const { counts } = await editTrip(db, tripId, draft, liveContext());
          const message = describeTripChange(counts);
          const offer = await offerAfterSave(db, tripId, flyingBefore, draft.flying);
          if (offer) setPending({ message, offer });
          else go({ name: 'trip', id: tripId, tab: 'packing', message });
        }}
      />
      {pending && (
        <FlyingOfferSheet
          offer={pending.offer}
          onAccept={async () => {
            const direction = pending.offer.direction;
            const bags =
              direction === 'add'
                ? await addFlyingBags(db, tripId, liveContext())
                : await removeFlyingBags(db, tripId, new Date().toISOString());
            const extra = bags.length > 0 ? ` ${describeFlyingOffer(direction, bags.map((b) => b.name))}` : '';
            go({ name: 'trip', id: tripId, tab: 'packing', message: `${pending.message}${extra}` });
          }}
          onDecline={() => go({ name: 'trip', id: tripId, tab: 'packing', message: pending.message })}
        />
      )}
    </>
  );
}
