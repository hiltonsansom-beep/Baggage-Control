# Baggage Control specification

Baggage Control is a personal holiday packing app for one person on an iPhone. It runs as a web app saved to the home screen, stores all data on the phone, and works offline.

## App name

- The app is called Baggage Control. Use this name in the page title, the manifest `name` and `short_name`, and the header of the Trips screen.
- The repository is called `Baggage-Control`.
- Check in phase 0 how the name appears under the home-screen icon, since iPhone may shorten long names.

This file is the source of truth for every build session. Update it when a decision changes.

## Platform and stack

- React with TypeScript, built with Vite
- Dexie over IndexedDB for storage
- vite-plugin-pwa for the manifest, home-screen icon and offline files
- Vitest for tests of the rule logic
- Hosted on GitHub Pages from a public repository, deployed with GitHub Actions, and only after every test passes (see "Checks and deployment")

## Checks and deployment

Added in the Housekeeping phase. The workflow is `.github/workflows/deploy.yml`.

- **Push to main.** The workflow runs `npm ci` and `npm test` first. Only if every test passes does it build and deploy to GitHub Pages. If a test fails, nothing is built or deployed and the published app stays as it was.
- **Pull request into main.** The workflow runs `npm ci`, `npm test` and `npm run build`, and never deploys. The pull request shows a pass or a fail before it is merged.
- **Run by hand.** Running the workflow from the Actions tab follows the push path: tests first, then build and deploy.
- **Node.** The workflow uses Node 22. Changing it is a decision for this file.
- **One deployment at a time.** A newer deployment replaces one still waiting. Pull request checks never wait on a deployment and never replace one.

## Privacy rule

The repository and the published app must contain no personal data. The built app ships with an empty database. Personal items are loaded on the phone by importing `seed.json` through the app's import screen. `seed.json` stays out of the repository and is listed in `.gitignore`.

The example list, `src/backup/starter-list.json`, is the one list that ships with the app (see "Friend-ready"). It is a general packing list with no personal data, so it is safe to keep in the public repository and to publish with the app. It is never loaded unless the user chooses it, so the database still starts empty.

## Navigation

A bottom bar with four tabs, Trips, Masterfile, Task library and Settings. Every full screen also has a Help button at the top right (rule 24 and "Help").

## Screens

| Screen | Contents |
|---|---|
| Trips | Upcoming trips sorted by start date, each with a packed-of-total count. Past trips below, newest first, with no count. A new trip button |
| New trip | Name, destination, start date, end date, flying switch, crossing borders switch, activity tags. Saving creates the trip, the starter bags, the auto-filled items and the auto-filled tasks |
| Trip header | Name, dates, nights, overall packed count, edit action, duplicate action, delete action |
| Packing tab | The checklist. Category view or bag view. Hide-ticked toggle. Search box. Filters for category, tag and to buy. Counts per group. Select mode to remove lines or move them to a bag. Remove for a whole category group. Undo after each bulk action |
| Bags tab | List of bags with name and kind. Add, rename, change kind, delete. On me is built in and cannot be deleted |
| Occasions tab | Occasions in date order. Each shows name, date, optional time, note and its items. Add, edit, delete |
| Tasks tab | The trip's tasks with ticks and a done-of-total count. Add a task from the library or a one-off task, rename a task, remove a task. Add task also brings back removed tasks, one-off tasks included |
| Trip item sheet | Quantity, bag, category, to buy, note, remove from trip, save to masterfile (for one-offs). For an occasion item, also its occasion and its description. Changing the category can ask about the Masterfile (rule 22) |
| Add to trip | A Removed earlier list of every line removed from the trip, one-off items and occasion items included (rule 19). Then masterfile items not on the trip, grouped by category. Search and multi-select. Includes default-off items. Also a one-off item with name and category |
| Masterfile | All active items grouped by category, with search and filters for category and tag. Add and edit items. Archive items. Select mode for bulk edit. Archived view with restore |
| Task library | Task templates with their tags. Add, edit, archive. Archived view with restore |
| Settings | Manage categories: add, rename, archive and restore. Manage activity tags. Export, with the date and time of the last export. Import a backup, or use the example list in place of all data. Storage persistence status. How Baggage Control works, which opens the help tour at its first page (see "Help"). Version label |
| Welcome and help tour | A short series of pages explaining the app, each with an illustration, a title, one or two sentences and Next, with Back from the second page. At first launch it also has Skip. Shown at launch on a phone with no data, and opened by the Help button and from Settings, when it has four extra pages and every page has Close. On a phone with no data the last page offers Use the example list, Import a backup and Start empty, and otherwise only Done (see "Friend-ready" and "Help") |
| Load error | Shown in place of the whole app, never a blank page, when the database cannot be opened or has not opened within 10 seconds, or a screen fails to load its data or crashes. Says the data could not be loaded and that nothing has been changed. Try again, and Export a backup when the data can still be read (see "Load errors in Housekeeping") |

## Records

Every record has `id`, `createdAt`, `updatedAt` and `deletedAt` (empty unless deleted). Nothing is erased outright. Lists ignore records with `deletedAt` set.

- `id` is a permanent string. Records created in the app use UUIDs. Imported records keep the IDs in the file, which can be any non-empty string that is unique within its list, such as `cat-clothing`, `tag-ski` or `item-wool-socks`. References between records match on the exact string.
- `createdAt` and `updatedAt` are ISO 8601 date-time strings. `deletedAt` is an ISO 8601 date-time string, or `null` when the record is not deleted.
- Trip and occasion dates are `YYYY-MM-DD` strings. An occasion `time` is `HH:MM`, or `null` when not set.
- Empty optional references (`masterItemId`, `bagId`, `occasionId`, `templateId`) are `null`. Import also reads a missing or empty-string value as `null`.

| Record | Fields |
|---|---|
| Category | name, order, archived |
| Tag | name, kind (`activity` or `system`), archived |
| MasterItem | name, categoryId, order, tagIds, defaultOn, packLast, keepInCabin, archived |
| TaskTemplate | name, tagIds, order, archived |
| Trip | name, destination, startDate, endDate, flying, crossingBorders, activeTagIds |
| Bag | tripId, name, kind (`cabin`, `hold` or `other`), isOnMe, order |
| TripItem | tripId, masterItemId (empty for one-offs), name, categoryId, quantity, bagId, packed, toBuy, note, packLast, keepInCabin, occasionId, occasionDescription, touched, removedByUser |
| Occasion | tripId, name, date, time, note |
| TripTask | tripId, templateId (empty for one-offs), name, done, order, touched, removedByUser, addedByHand |

- `order` on a MasterItem stays in the records and in the Backup file layout, but it no longer decides the order items are shown in: items are listed alphabetically (rule 23). A new or moved item still takes the next `order` at the end of its category.
- `addedByHand` on a TripTask is true for any task added through Add task, whether from the library or as a one-off, including a task added back after it was removed, and false otherwise, as for tasks added by auto-fill or by rule 4. Existing tasks without it are treated as false.

Nights and whether a trip is upcoming are worked out from the dates and never stored. A trip is upcoming while its end date is today or later. Nights equal the number of days between start and end date.

## System tags

Two tags are fixed and cannot be edited. `tag-flying` is active when the trip's flying switch is on. `tag-borders` is active when the crossing borders switch is on. Activity tags are chosen by the user on each trip. When matching, a trip's active tags are its chosen activity tags plus any active system tags.

## Rules

1. **Auto-fill on a new trip.** A master item joins the trip if it is not archived, `defaultOn` is true, and it either has no tags or shares at least one tag with the trip's active tags. Task templates follow the same rule without the `defaultOn` check.
2. **Snapshot.** A trip item copies name, categoryId, packLast and keepInCabin from its master item when created. Later masterfile edits do not change existing trip items.
3. **Touched.** A trip item becomes touched when it is ticked, or when its quantity, bag, category, note or to-buy flag is changed. A trip item added to a trip by hand through Add to trip, whether a masterfile item or a one-off, is touched from the moment it is added, so turning a tag or switch off never removes it. This includes an item added back after the user removed it. Items added by auto-fill, including those added when a tag or switch is turned on, start untouched. A trip task becomes touched when it is ticked or renamed, or when it is added by hand (rule 18).
4. **Changing a trip after creation.** When a tag or switch is turned on, matching master items and task templates are added unless they are already on the trip or were removed by the user. When one is turned off, matching items and tasks are removed if they are untouched and no longer match any active tag. Touched ones stay. Saving does not change bags by itself. The flying switch can offer to add or remove bags, as rule 15 describes.
5. **Removing from a trip.** Sets `deletedAt` and `removedByUser`. The item can be added back through Add to trip, which clears both and also clears its packed tick, so a returning item always needs packing again. Its quantity and note are kept. This holds for every removed line, one-off lines and occasion items included (rule 19).
6. **Quantity.** Defaults to 1. Ticking is one tick per line whatever the quantity.
7. **Occasion items.** Created from the occasion screen. The user picks a master item as the type, or enters a one-off name and category, then adds a free-text description such as colour and brand. Each one is its own trip item with `occasionId` set and is never counted within a generic quantity. It shows in its normal category with a label of occasion name and date in both views.
8. **Duplicate.** Creates a new trip copying settings, bags, items, quantities, allocations, notes, occasions and tasks. Clears every tick and every to-buy flag, and resets touched, with three exceptions. Every copied line that has a bag is marked touched, so a later tag switch-off cannot remove an item that was placed in a bag. Every copied line that is linked to a master item, and whose category differs from that master item's category when the trip is duplicated, is marked touched too, so a later tag switch-off cannot remove a line that was moved to another category on the trip (rule 22). A one-off line has no master item to differ from, so only a bag marks it. Every copied task keeps `addedByHand` and is marked touched when `addedByHand` is true, so a later tag switch-off cannot remove a task that was added by hand; other copied tasks have touched reset. The user sets new dates, and occasion dates move by the same number of days as the start date. Items whose master item is now archived are left out. Changing a trip's dates later does not move occasions.
9. **Progress.** Packed count equals ticked lines over all lines on the trip. Tasks are not counted. Counts always show full totals, also when ticked items are hidden.
10. **Pack last.** In category view, pack-last items sit in their own group at the end of the list. In bag view, they sit at the bottom of their bag under a Pack last divider.
11. **Unassigned.** In bag view, items with no bag sit in an Unassigned group at the top.
12. **Save to masterfile.** A one-off trip item can be saved as a new master item. The user picks category, tags and flags. The trip item is then linked to it.
13. **Archive.** Archived master items disappear from the masterfile, auto-fill and Add to trip, but stay on existing trips. They can be restored from the archived view.
14. **Delete trip.** Deleting asks for confirmation that names the trip, then sets `deletedAt` on the trip and on all its bags, trip items, occasions and trip tasks, so nothing is erased. The trip disappears from every list.
15. **Flying switch and bags.** When Edit trip turns flying on, offer to add a Cabin bag of kind `cabin` and a Suitcase of kind `hold`, adding only the kinds the trip does not already have. When Edit trip turns flying off, offer to remove the trip's `cabin` and `hold` bags that have no items in them. Bags with items are never removed. The user can decline either offer. The offer is made after the trip is saved, so it reflects any items that saving added or removed.
16. **Delete occasion.** Deleting asks for confirmation that names the occasion, then sets `deletedAt` on the occasion and on all its occasion items, so nothing is erased. The occasion and its items disappear from every list. Occasion items that were already removed keep their original `deletedAt`.
17. **Occasion date warning.** When an occasion's date falls before the trip's start date or after its end date, a warning shows on the occasion card and in the occasion form. The warning never blocks saving. It is worked out from the occasion's date and the trip's current dates and is never stored, so it updates when the trip's dates change, including after Duplicate.
18. **Tasks added by hand.** A task added to a trip by hand, whether from the library or as a one-off, counts as touched from the moment it is added, so turning a tag or switch off never removes it. This includes a task added back after the user removed it. Tasks added by auto-fill, including those added when a tag or switch is turned on, start untouched. A task added by hand also has `addedByHand` set, so Duplicate keeps it touched (rule 8).
19. **Restoring removed lines and tasks.** The Removed earlier list in Add to trip offers every line removed from the trip, including one-off items and occasion items, not only lines linked to the masterfile. A one-off item or an occasion item counts as removed when the user removed it (`removedByUser` is set, rule 5). A line linked to the masterfile also counts when a tag or switch turned off removed it (rule 4), as before. An occasion item is offered only while its occasion still exists, so items deleted along with an occasion (rule 16) are never offered. The Removed earlier list in Add task offers removed one-off tasks as well as library tasks. A restored line or task comes back as the same record: `deletedAt` and `removedByUser` are cleared, its tick is cleared (`packed` for a line, `done` for a task), and everything else is kept, including a line's description, quantity, note, bag and to-buy flag and a task's name and order. Restoring counts as adding by hand: a restored line is marked touched (rule 3) and a restored task is marked touched and added by hand (rule 18).
20. **Archived categories.** A category can be archived only when it has no active master items (live and not archived). Archiving sets `archived`, never `deletedAt`, and restoring clears it, leaving everything else as it was. An archived category is hidden from every category chooser: the item editor, bulk Move on the Masterfile, the one-off forms in Add to trip and on occasions, Save to masterfile, the Category chooser on the trip item sheet (rule 22), and the category filters on the Masterfile and the Packing tab. Trip lines and archived master items keep it, so it still shows as their category on existing trips and in the Masterfile's archived view.
21. **The welcome screen never replaces data.** Its three choices are offered only while the phone holds no data. Use the example list and Start empty write only to a phone that is still empty at that moment, checked in the same transaction as the write, and change nothing otherwise. Import a backup opens the import screen, which asks before replacing anything as usual. When the phone holds data, the welcome screen offers only Done.
22. **Changing a line's category on a trip.** The trip item sheet has a Category chooser on every line: ordinary lines, one-off lines and occasion items. Saving a different category changes that line on that trip only. No other line, trip or master item is changed by it, so other trips are never affected (rule 2 still holds), and the line is marked touched (rule 3), so turning a tag or switch off never removes it. The chooser offers the categories that are not archived (rule 20). A line that already sits in an archived category shows it, marked as archived, so the line can stay where it is. The line moves into its new category on the Packing tab at once, in its alphabetical place (rule 23). After the change is saved, for an ordinary line, meaning a line linked to a master item that is not an occasion item, whose master item is not archived and is not already in the new category, the app asks "Also change it in the Masterfile for future trips?" with Yes and No. Yes moves the master item to the new category, following the existing Masterfile edit behaviour (it takes the next `order` at the end of that category), and changes no existing trip line. No leaves the masterfile unchanged, so only this line moves. Closing the question counts as No. The question is never asked for a one-off line or an occasion item. For example, changing Ski goggles (Ski tag) to another category and answering Yes moves it in the Masterfile too, so the next Ski trip starts with it there, while trips already made keep it where they have it. Answering No leaves the Masterfile as it was.
23. **Alphabetical order.** Wherever items are listed within a category or group, they are sorted alphabetically by name, ignoring case and accents, using the UK English locale (`en-GB`), with numbers compared by value, so "2 pairs" comes before "10 pairs". One-off items and occasion items are mixed in alphabetically and are never placed at the end. This holds in the Masterfile and its archived view, Add to trip, the occasion item picker, the items under each occasion, and on the Packing tab in category view (every category and the Pack last group) and in bag view (the Unassigned group, every bag, and the Pack last divider inside each). A group that gathers lines from more than one category, such as Pack last, Unassigned or a bag, is sorted by name across all of them, not category by category. One shared function sorts every one of these lists (`src/masterfile/itemOrder.ts`), so they cannot disagree. An occasion item (rule 7) sits directly after the ordinary line of the same item, followed by the other occasion items of that item by occasion date and time, then description. Categories keep their order (the `order` of the Category records) and bags keep theirs: only the items inside them are sorted. Items whose names match, ignoring case and accents, and the zeros at the front of a number, keep a steady order: lines of one master item stay together with the ordinary line first, and then by id, so nothing jumps about. The `order` field on master items no longer decides display order (see Records). The Removed earlier list (phase 8) is not a category or group, so it keeps its own order.
24. **Help on every full screen.** Every full screen has a Help button at the top right: a question mark with the accessible name "Help". It sits in the screen's header, below the iPhone's safe area, and never over another control. It is not on pop-up sheets, nor on the help tour itself. It opens the help tour at the page that matches the screen it is on, and closing the tour returns to that screen exactly as it was left, with nothing changed (see "Help"). The tour's last page follows rule 21: the three start choices only while the phone holds no data, otherwise only Done.

## Bags and cabin warning

- New trip starter bags. Always On me (kind `other`, `isOnMe` true). When flying, also Cabin bag (`cabin`) and Suitcase (`hold`). When not flying, also Bag (`other`).
- On a flying trip, a trip item with `keepInCabin` true placed in a `hold` bag shows a warning on the item. In bag view, that bag shows a warning count.
- Bags that are also packed items, such as Day bag, stay ordinary items.
- Deleting a bag that has items asks for confirmation and leaves its items unassigned. On me cannot be deleted.
- The flying switch can add or remove the cabin and hold bags after the fact (rule 15).

## Packing tab behaviour

- The view toggle switches between category and bag grouping. Both share the same tick state.
- The hide-ticked toggle hides ticked lines in both views. A ticked line stays visible for a moment after ticking so a mis-tap can be undone.
- Filters combine with search. The to-buy filter shows only lines with to buy set.
- Category order follows the Category records. Items within a category, the Pack last group and every bag are listed alphabetically by name, with one-offs and occasion items mixed in (rule 23).

## Trips behaviour

- **Trips list.** Upcoming trips are sorted by start date, soonest first. Past trips are sorted by start date, newest first. Ties break on end date, then name. Past trips show no packed count. A trip is upcoming while its end date is today or later, using the date on the phone.
- **New trip.** The name is required (up to 60 characters). The destination is optional. Dates default to today and a week later. If the start date is moved past the end date, the end date moves with it. The end date must be on or after the start date. Archived tags are not offered. Saving writes the trip, starter bags, auto-filled items and auto-filled tasks in one database transaction. New items start unassigned, with quantity 1.
- **Edit trip.** Applies rule 4 and reports how many items and tasks were added and removed. Changing the dates does not move occasions. Saving never changes bags by itself. When the flying switch has changed, an offer about bags follows the save (rule 15).
- **Duplicate.** Asks for a name (default: the old name with "(copy)"), a start date (default: today) and an end date. Changing the start date moves the end date with it so the trip keeps its length. The copy opens when saved.
- **Delete.** Records that were already deleted, such as items the user removed earlier, keep their original `deletedAt`. A deleted trip cannot be restored from the app yet.
- **Trip screen.** The Packing and Bags tabs are fully built in phase 4 (see "Packing and Bags in phase 4" below). The Occasions tab is built in phase 5 (see "Occasions in phase 5" below). The Tasks tab is built in phase 6 (see "Tasks in phase 6" below).
- **Staying put.** Switching to another tab and back returns to the same place in Trips.

## Packing and Bags in phase 4

Where the sections above are silent, phase 4 builds this.

- **Views.** Category view groups in category order (alphabetical inside, one-offs mixed in, rule 23), then a Pack last group, also alphabetical. Bag view shows Unassigned first, then each bag in its order, each alphabetical (rule 23). A line whose bag is missing or deleted counts as unassigned. In bag view every group, Unassigned included, puts its pack-last lines at the bottom under a Pack last divider. A group with no lines is not shown.
- **Ticking.** Tapping a line's circle ticks or unticks it and marks it touched (rule 3). Unticking never clears touched. With hide-ticked on, a ticked line stays visible for 4 seconds so a mis-tap can be undone.
- **Counts.** The overall count (in the trip header) and every group count are ticked lines over all lines. They ignore hide-ticked, search and filters. A group stays on screen, with its count, while any of its lines matches the search and filters, even when its ticked lines are hidden.
- **Search and filters.** Search matches the line name, by the same rules as the Masterfile. For an occasion item it also matches the description and the occasion name. The category filter uses the line's own category. The tag filter uses the linked master item's current tags, since trip items do not copy tags, so a one-off that was never saved to the masterfile matches no tag. To buy shows lines with to buy set. Everything combines.
- **Cabin warning.** On a flying trip, a line with `keepInCabin` in a `hold` bag shows a warning in both views. In bag view the hold bag also shows how many such lines it holds, counting every line, ticked and hidden ones included.
- **Controls.** The view toggle, the hide-ticked switch, the To buy filter and the Add to trip button are always showing. Search and the category and tag filters sit behind a Search & filter button, which is tinted while any of them is set, so the checklist starts high on the screen.
- **Remembered view.** The view, the hide-ticked toggle, search, filters and whether the search panel is open are remembered per trip until the app is closed.
- **Trip item sheet.** Opened by tapping a line. Quantity is a whole number from 1 to 999. Bag is any of the trip's bags, or Unassigned. Category is any category that is not archived, and the line's own category if that is archived, marked as such (rule 22). Saving marks the line touched only if something changed. Remove from trip follows rule 5 and asks for no confirmation, because Add to trip brings it back. Save to masterfile is offered only on one-off lines (rule 12): the item editor opens with the line's name and category, and once saved the line is linked to the new master item and takes its name, category, pack last and keep in cabin.
- **Add to trip.** A full screen opened from the Packing tab. It lists live, non-archived master items with no live generic line on the trip, including default-off items, grouped by category and alphabetical inside (rule 23), with search and multi-select. Items removed earlier are in the Removed earlier list at the top (see phase 8). A removed item added back is the same trip line returned (rule 5): `deletedAt`, `removedByUser` and the packed tick are cleared, and everything else on it, including quantity, note, bag and to-buy flag, is kept. Removed one-off lines and occasion items are returned the same way (rule 19). A new occasion item is still made only from its occasion. A one-off has a name (up to 60 characters) and a category, quantity 1 and no flags. Every line added here is touched (rule 3).
- **Bags tab.** Each bag shows its name, kind, item count and, where relevant, a cabin warning count. Tapping a bag opens a sheet to rename it, change its kind or delete it. Add bag opens the same sheet. Names are 1 to 40 characters and need not be unique. On me can be renamed and given another kind, never deleted. An empty bag is deleted at once. A bag with items asks first, then its items become unassigned (their bag changes, so rule 3 marks them touched). New bags go at the end.
- **Flying offer.** After Edit trip saves with the flying switch changed, if the offer is not empty, a sheet asks. Adding creates "Cabin bag" (`cabin`) and "Suitcase" (`hold`), only the kinds missing. Removing deletes empty `cabin` and `hold` bags, never On me. Closing the sheet counts as declining.

## Occasions in phase 5

Where the sections above are silent, phase 5 builds this.

- **Occasions tab.** An Add occasion button, then the trip's occasions in date order, then time order (an occasion with no time follows the timed ones on the same date), then name. Each shows its name, date, time if set, note and its items, alphabetically (rule 23), with Edit and Add item buttons.
- **Occasion form.** A sheet. The name is required, up to 60 characters. The date is required and starts at the trip's start date. The time is optional (`HH:MM`). The note is optional. An occasion's date need not fall within the trip's dates, but a warning shows when it does not (rule 17). Delete is in the edit sheet and follows rule 16: it asks first, naming the occasion and saying how many items go with it.
- **Adding an occasion item (rule 7).** Add item opens a full screen listing every live, non-archived master item grouped by category and alphabetical inside (rule 23), with search. Tapping one asks for a description, then adds it. A one-off button asks for a name, a category and a description. The description is optional. After adding you stay on the screen to add more.
- **What an occasion item is.** Always a new line with `occasionId` and `occasionDescription` set, quantity 1 and no bag. It is added by hand, so it starts touched (rule 3). From a master item it copies name, category, pack last and keep in cabin (rule 2). It is added even when the trip already has a generic line for the same master item, and it never changes that line or its quantity. Rule 4 never adds or removes occasion items.
- **Occasion item sheet.** Tapping an occasion item, on its occasion or on the Packing tab, opens the trip item sheet. For an occasion item it also shows the occasion label and lets you edit the description. Changing the description does not mark the line touched (rule 3). Removing follows rule 5. Save to masterfile works on one-off occasion items too (rule 12).
- **Packing tab.** An occasion item is an ordinary line for ticking, counts, hide-ticked, filters and the cabin warning. It sits in its own category in category view and in its own bag in bag view. It shows its description under its name and a label of occasion name and date, in both views. Within a category it is listed alphabetically with the other lines (rule 23): directly after the ordinary line of the same item, then by occasion date and time, then description.
- **Duplicate.** Occasion items are copied with their occasion (rule 8).
- **Date warning.** An occasion whose date is outside the trip's dates shows the warning from rule 17 in Deep Terracotta (`#8F5A43`), under its date on the card and under the date field in the form. A date equal to the start date or the end date is inside. The form's warning follows the date field as it is changed. It never stops Save.

## Tasks in phase 6

Where the sections above are silent, phase 6 builds this.

- **Task library.** An Add task button, then the active templates (live, not archived) in order, then name. Each shows its name and its tags, system tags included, or "Every trip" when it has none. Tapping one opens the editor. An Archived button opens the archived view, where each template has a Restore button.
- **Template form.** A sheet. The name is required, up to 60 characters, and need not be unique. Tags are chosen from the two system tags and the active activity tags, as for master items. A tag that has since been archived and is still on the template shows as "Archived tag" so it can be removed. A template with no tags suits every trip (rule 1). Archive is in the edit sheet.
- **New and archived templates.** A new template goes at the end of the list: its order is one more than the highest order of any live template, archived ones included. Archiving sets `archived`, never `deletedAt`, and restoring clears it, leaving everything else as it was. An archived template is never auto-filled onto a new trip (rule 1), never added by rule 4 and not offered by Add task, but its tasks stay on existing trips. Editing a template does not change tasks already on trips, as with rule 2.
- **Tasks tab.** A "done of total" count of the trip's live tasks, which is never part of the packed count (rule 9). Then an Add task button, then the live tasks in order, then name. Tapping a task's circle ticks or unticks it. Ticking marks it touched, and unticking never clears touched (rule 3). Tapping the task opens a sheet to rename it, which marks it touched only if the name changed (rule 3), or to remove it.
- **Removing a task.** Sets `deletedAt` and `removedByUser`, with no confirmation, as in rule 5. Any removed task can be added back from Add task, one-off tasks included (rule 19).
- **Add task.** A sheet listing the active templates that have no live task on the trip, including those whose task was removed earlier, by the user or by a tag or switch turned off (these are in the Removed earlier list at the top, see phase 8, together with removed one-off tasks). Tapping one adds it, and the sheet stays open for more. A task removed earlier comes back as the same task: `deletedAt`, `removedByUser` and `done` are cleared, and its name and order are kept. Anything else becomes a new task with the template's name and order. Either way the task is touched (rule 18). A one-off task has a name of up to 60 characters, no template, and goes at the end of the list, with an order one more than the highest on the trip. Rule 4 never adds or removes one-off tasks.
- **Duplicate.** Tasks are copied as rule 8 says.

## Export, import and updates in phase 7

Where the sections above are silent, phase 7 builds this.

- **Export.** In Settings. The file holds all nine lists in the Backup file layout, every record as stored, deleted ones included, as JSON indented by two spaces. The date in the file name is today's date on the phone. Where the phone can share files, the share sheet opens with the file, so iPhone offers Save to Files. Otherwise the file downloads. When the export finishes, a message gives the file name and the number of records. Closing the share sheet without choosing anything saves nothing and says so.
- **Import screen.** An Import button in Settings opens a full import screen, with a button back to Settings. When the phone has no data, the Masterfile tab shows the same import flow in place. Both use the same import code. The steps: choose a file. If it cannot be read or is not a valid backup, say why and offer to choose another. Otherwise show the file name and the record counts for each list. If the phone holds any data, offer to export it first, with Export current data and Skip. Then ask for confirmation, saying that everything on the phone will be replaced and that this cannot be undone. Cancel leaves everything as it was. The import is one transaction, so a failed import leaves the phone's data unchanged. The result shows the counts imported. When the phone holds no data, the export offer is skipped, as there is nothing to export.
- **Update banner.** When a new version is waiting, a small banner at the top of the screen says so, with a Reload button. It stays until tapped. Tapping it switches to the new version and reloads. The app never reloads by itself, even if the new version takes control some other way. Fully closing and reopening the app also loads a waiting version, as for any web app.
- **Version label.** Under the Settings title, for example "Version 1.0.0 · abc1234": the `package.json` version and the short hash of the commit the app was built from.

## Bulk actions on the Packing tab in phase 7b

Where the sections above are silent, phase 7b builds this. It follows select mode on the Masterfile (see "Masterfile and tag behaviour"). It adds no new rule: removing follows rule 5 and moving to a bag follows rule 3.

- **Select mode.** A Select button joins Search & filter and Add to trip in the Packing tab's controls, so it is always showing. It works in category view and in bag view. While select mode is on, tapping a line selects or unselects it instead of opening the item sheet, and a selection circle takes the place of the packed circle, so a line cannot be ticked until select mode ends. A bar stays at the top of the screen with the number selected, Select all (Select none when every line on screen is selected), Done, and the two actions, Remove and Move to bag. Both actions are off while nothing is selected. After Move to bag the lines stay selected, so another action can follow, as on the Masterfile. Lines that Remove has removed leave the selection. Done, or tapping Select again, ends select mode and clears the selection.
- **Only what is on screen.** An action applies only to selected lines that are on screen at that moment, so search, filters and hide-ticked never change lines out of sight. A line that was selected and is now hidden is left alone and is not counted as selected. Select all selects the lines on screen. Changing the view keeps the selection, and the same rule then applies to what the new view shows.
- **Remove.** Removes each selected line as rule 5 says: `deletedAt` and `removedByUser` are set. It asks for no confirmation, because Undo follows. A removed line is not brought back by turning a tag on (rule 4): Swim shorts (Beach tag), once removed, stay removed when the Beach tag is turned off and on again. Any removed line can be added back through Add to trip (rules 5 and 19), whether it came from a master item, is a one-off line or is an occasion item, so Undo is not the only way back. An occasion item that is selected is removed like any other selected line.
- **Move to bag.** Opens a list of the trip's bags in bag order, On me included. Choosing one moves each selected line to that bag and marks it touched (rule 3), so a later tag switch-off cannot remove it. A selected line that is already in that bag is left as it is, is not marked touched and is not counted. Unassigned is not offered here; a line can still be unassigned from its item sheet. The cabin warning follows the line to its new bag, as for any line (see "Bags and cabin warning").
- **Remove a whole category group.** In category view, each category heading has a Remove button. It is not shown while select mode is on, and bag view has none. It removes every live line in that category on the trip as rule 5 says, ticked or not, whatever search, filters and hide-ticked are hiding. The heading's count already covers the whole category (see "Packing and Bags in phase 4", Counts). A line of that category that sits under Pack last (rule 10) is removed too. Occasion items in the category are never removed this way: they stay, and the message says how many. The Pack last heading has no Remove button, and neither has a No category heading. For example, Remove on Peptides and injection kit removes its lines and leaves any occasion items in it where they are.
- **Undo.** After each of the three actions (Remove, Move to bag, removing a category group), a message appears above the tab bar with the number of lines changed and an Undo button. Both go after 8 seconds. Undo puts every line the action changed back exactly as it was before: `deletedAt`, `removedByUser`, `bagId`, `packed`, `touched` and every other field, `updatedAt` included. It restores the lines as they were before the action, so a change made to the same lines during those 8 seconds is overwritten. A new bulk action replaces the message, and leaving the Packing tab ends it, so only the latest action can be undone. Once the message has gone, a removed line can still come back through Add to trip as usual, whatever kind of line it is (rules 5 and 19). An action that changes nothing shows its message with no Undo button.
- **Messages.** Removing shows, for example, "Removed 3 lines." Moving shows "Moved 3 lines to Cabin bag." Removing a category group shows "Removed 6 lines from Peptides and injection kit. 1 occasion item left in place." Where nothing changes, the message says so, for example "Those lines are already in Cabin bag." or "Nothing to remove from Peptides and injection kit. 2 occasion items left in place."
- **Everything else keeps working.** Counts, hide-ticked, search, filters, the cabin warning and occasion labels are worked out from the trip's live lines, so they follow the new actions. Removed lines leave every count (rule 9), and Undo puts them back in.

## Restoring, last exported, empty states and errors in phase 8

Where the sections above are silent, phase 8 builds this. It adds rule 19 and the Settings line below, and tidies the whole app.

- **Removed earlier in Add to trip.** A Removed earlier list sits at the top of the screen, under the search box and above the category groups. It holds every line rule 19 offers: masterfile lines, one-off lines and occasion items. The most recently removed come first, then by name as rule 23 sorts names. A masterfile item removed earlier is shown there and not again in its category group, so nothing is listed twice. Search applies to both lists, with the same matching as the Packing tab: the line's name, and for an occasion item also its description and its occasion's name. Each row shows the name, an occasion item's description, then the category, followed by "One-off" for a one-off line or the occasion's name and date for an occasion item. Rows are selected like any other row, and the Add to trip button restores every selected line as rule 19 says, together with anything else selected.
- **Removed earlier in Add task.** The sheet has a Removed earlier list at the top: removed library tasks (a live, non-archived template with no live task on the trip) and removed one-off tasks. The most recently removed come first, then by name. Tapping one restores it as rule 19 says, and the sheet stays open for more. The From the library list below holds the templates that are not removed earlier.
- **Messages after adding.** Add to trip says, for example, "Added 2 items to the trip.", "Restored 2 items to the trip." or "Added 1 item to the trip and restored 2 items." Add task says "Added “Name”." for a new task and "Restored “Name”." for one that came back.
- **Last exported.** A line in the Export section of Settings. It shows the date and time of the last successful export in the phone's own time, for example "Last exported: 9 Dec 2026, 14:32", or "Never exported". The date is recorded only when an export finishes, by the share sheet saving the file or by a download. Closing the share sheet, or an export that fails, records nothing. Exporting from the import screen's export-first offer counts too. The line shows in Deep Terracotta (the warning text colour) when there has never been an export, or the last export was more than 30 days ago (more than 30 times 24 hours before now), while the phone holds data. "Holds data" means what it means for the import screen: any record in any of the nine lists. With nothing on the phone the line never warns. The date is stored on the phone outside the database, is not part of the backup file layout, and an import does not change it.
- **Empty states.** Every list shows a short message, in the voice described under Look, when it has nothing to show: no trips, no upcoming trips, an empty trip, no occasions, an occasion with no items, no tasks, no bags beyond On me, no activity tags, an empty Task library, no archived items, no archived templates, nothing removed earlier (in Add to trip and in Add task), a masterfile or library with nothing left to add, and a search or filter that finds nothing.
- **Error messages.** Every save, export and import that fails shows a message in plain words and leaves the data unchanged. Each save is one database transaction, so a failure part-way writes nothing, and an export builds its file before anything is shared. A full phone is reported as storage being full, with a suggestion to export a backup. The one exception is an export that fails because the phone is full: it suggests freeing up space instead. A message already written for a known problem, such as "This trip no longer exists.", is shown as it is. Any other failure says that something went wrong and that nothing was changed. No message shows raw technical text.
- **Touch targets and labels.** Every control is at least 44 by 44 points and has an accessible name. A button repeated down a list, such as Restore, Rename or Archive, names the item it acts on.

## Load errors in Housekeeping

Where the sections above are silent, the Housekeeping phase builds this. It does for a failure to load what the phase 8 error messages do for a failure to save.

- **When it shows.** In place of the whole app, tab bar included, when the database cannot be opened or has not opened within 10 seconds of launch (see "Friend-ready"), or a screen fails to load its data or crashes while it is showing. Without it the page would go blank. The database is checked as the app launches, because a screen waiting on a database that will not open never reports a failure, it just stays empty. A failed save, export or import is not a load error: it keeps its own message (phase 8).
- **What it says.** In plain words: the app could not load its data, and nothing has been changed. It shows no raw technical text, as phase 8 requires. Reading is all it ever does, so it writes nothing.
- **Try again.** Always shown. It reloads the app.
- **Export a backup.** Shown only when every record can still be read from the database. It is the same button as in Settings: the same file, the same share sheet or download, and a successful export records the last exported date as usual. When the data cannot be read, including when the database will not open, the button is not shown and the screen says that a backup cannot be made right now.
- **Look.** Values from `src/theme.ts` only, and every control at least 44 by 44 points with an accessible name.
- **Tests.** The logic is tested in `src/errors/loadFailure.test.ts` and `src/components/ErrorBoundary.test.ts`. There is no DOM test setup yet (see Backlog), so the screen itself is checked by hand.

## Friend-ready

Where the sections above are silent, the Friend-ready phase builds this. It adds rules 20 and 21. Someone other than the owner can install the app, learn how it works and start from a general list.

- **The example list.** `src/backup/starter-list.json` is a starter backup in the Backup file layout: 13 categories, the two system tags, the Ski, Beach and Gym activity tags, 80 general master items and 4 task templates, with no trips. It contains no personal data and is safe to keep in the public repository. It is bundled with the app, so it works offline. It is loaded only through the existing import code (the same check and the same one-transaction write as a backup file) and passes the import check exactly as it is. Its contents are not edited by the app.
- **Welcome screen.** Six short pages, each with an illustration, a page number ("2 of 6"), a title and one or two plain sentences in UK English, with a Next button and a Skip option. In order, the pages explain the Masterfile; how a new trip fills itself from its activity tags and the flying and crossing borders switches; packing with bags and the cabin warning; occasions and tasks; exporting backups; and a last page that has no Next or Skip. Skip closes the welcome screen. It is shown in place of the app and its tab bar. This is the first-launch tour: the Help button opens a longer version of it (see "Help").
- **When it shows.** Automatically at launch when the phone holds no data (any record in any of the nine lists, as for the import screen) and the welcome screen has not been completed. Skip, Done and each of the three choices complete it. Completion is recorded on the phone outside the database, like the last exported date, so it is not part of the Backup file layout and an import does not change it. A How Baggage Control works button in Settings opens the help tour at any time (see "Help").
- **The last page.** On a phone with no data it offers three choices (rule 21). Use the example list loads the example list into the empty phone and opens the Masterfile. Import a backup opens the import screen in Settings. Start empty creates only the two system tags, Flying (`tag-flying`) and Crossing borders (`tag-borders`), and opens Settings to add categories. When the phone holds data, the last page offers only Done, which goes back to where the user was. If a choice fails, the message says why, in plain words, and the page stays open.
- **Illustrations.** One on each page, drawn in code as an inline SVG in a simple flat style: a checklist, two luggage tags, a bag with a warning mark, a calendar, a saved file and a suitcase. They use only colours from `src/theme.ts`, following "Look": Soft Sage for the main shapes, Warm Sand, Sand Hairline and Pure White for the rest, Signature Olive only for small accents, and Muted Terracotta only for the warning mark. They contain no text, and no images, fonts or icons from outside the project. They are decorative and hidden from screen readers, which read the title and sentences. Their height on screen is `illustrationHeight` in the theme, small enough that every page fits on an iPhone screen without scrolling, the last page with its three choices included.
- **Use the example list in Settings.** A button in the Import section, next to Import a backup, with words saying it replaces all data on the phone. It opens the import screen with the example list already chosen, so it follows the same steps from the same code as a backup file: the record counts, the offer to export the current data first when the phone holds data, and the confirmation that everything on the phone will be replaced. Cancel leaves everything as it was.
- **Categories in Settings.** A Categories section above Tags. The active categories in order, each with its number of active items and Rename and Archive buttons, then a form to add one, then any archived categories with Restore. Names follow the rules for tag names: 1 to 30 characters, unique ignoring case and accents across every category, archived ones included. A new category goes at the end of the order: one more than the highest order of any live category, archived ones included. Renaming keeps the ID, so items and trip lines show the new name. Archiving follows rule 20: a category that still has active items is not archived, and the message says how many and suggests moving them first with Select and Move in the Masterfile. An archived item restored into an archived category comes back in that category, and the item editor then shows the category marked as archived so the item can stay in it or move.
- **Database timeout.** If the database has not opened within 10 seconds of launch, the load error screen shows in place of the app, rather than an empty app that waits for ever. Its check for whether a backup can be made also gives up after 10 seconds, and then says that a backup cannot be made right now.
- **Tests.** The logic is tested in `src/backup/starterList.test.ts`, `src/welcome/welcome.test.ts`, `src/welcome/illustrations.test.ts`, `src/masterfile/categoryManagement.test.ts` and `src/errors/loadFailure.test.ts`. There is no DOM test setup yet (see Backlog), so the screens themselves are checked by hand.

## Category and order

Where the sections above are silent, the Category and order phase builds this. It adds rules 22 and 23, and takes manual reordering of items out of the Backlog.

- **Category on the trip item sheet.** A Category chooser sits between Bag and To buy, on every line. It is the same kind of chooser as the item editor's, listing the categories that are not archived in category order, plus the line's own category when that is archived, marked as such. A line whose category no longer exists shows it as No category. Save writes the category together with the rest of the sheet in one database transaction, and marks the line touched only if something changed (rule 3). Cancel changes nothing.
- **The Masterfile question.** After a save that changed the category, a sheet asks "Also change it in the Masterfile for future trips?", names the item and the new category, and offers Yes and No, each at least 44 by 44 points. It is asked only as rule 22 says. It is also not asked when the master item is deleted or already in the new category, since there would be nothing to change. Closing the sheet counts as No, as closing the flying offer counts as declining (rule 15). The line has already moved by then, so a failure when moving the master item leaves the line where it is, says so in plain words and changes nothing in the masterfile.
- **Moving the master item.** Done by the Masterfile's own edit code (`draftFromItem`, `validateDraft` and `updateMasterItem` in `src/masterfile/edit.ts`), not a second copy of it, in one transaction that first checks the master item is still live and not archived and the category is still not archived (rule 20). No trip line is changed, so trips already made are never affected (rule 2).
- **Alphabetical order.** `sortByName` in `src/masterfile/itemOrder.ts` is the one place names are put in order. It compares with `Intl.Collator('en-GB', { sensitivity: 'base', numeric: true })`, so "ski goggles" and "Ski goggles" count as the same name, an accented letter sorts as its plain letter, and punctuation and spaces count. Numbers are compared by value, not character by character, so "2 pairs" comes before "10 pairs", and a number with a zero at the front counts as the same number as it does without. The Masterfile, its archived view, Add to trip and the occasion item picker group with `groupByCategory`. The Packing tab, in both views, and the items under each occasion use the same function through `src/rules/tripItemGroups.ts`. The Removed earlier list's tie-break on name calls the same `compareNames`. Nothing else compares item names.
- **Pack last, Unassigned and bags.** These groups hold lines from several categories. They are sorted by name across all of them, not by category first (rule 23). Category view's category groups are unchanged apart from the order inside them.
- **Tests.** The logic is tested in `src/masterfile/itemOrder.test.ts`, `src/rules/categoryChange.test.ts`, `src/rules/alphabeticalLists.test.ts` and `src/trips/categoryChangeStore.test.ts`, with the ordering tests in `src/masterfile/filter.test.ts`, `src/masterfile/bulk.test.ts`, `src/rules/addToTrip.test.ts`, `src/rules/tripItemGroups.test.ts` and `src/rules/packingView.test.ts`, and the rule 3 tests in `src/rules/touched.test.ts`, brought up to date. There is no DOM test setup yet (see Backlog), so the sheet and the question are checked by hand.

## Help

Where the sections above are silent, the Help phase builds this. It adds rule 24 and a Help button on every full screen, and turns the welcome screen into a help tour that the button opens. It also changes rule 8 and the shared item sort (see "Category and order"), and takes no item out of the Backlog.

- **The Help button.** A round button showing a question mark, with the accessible name "Help" and a size of at least 44 by 44 points. It sits at the top right of the header of every full screen: the four main tabs (the Trips list, the Masterfile, the Task library and Settings), a trip's screen with its Packing, Bags, Occasions and Tasks tabs, New trip, Edit trip, Add to trip, the occasion item picker, the import screens in Settings (a backup file and the example list), and the archived views of the Masterfile and the Task library. These screens have a Back button at the top left and nothing at the top right, so the Help button takes the top right. A screen that later gets a control there puts the Help button beside it. The button sits inside the screen, below the safe area at the top of an iPhone, so it is never under the notch or the status bar. The title wraps before it, so it never covers text or another control. It scrolls away with the header, as the title does. It is not on pop-up sheets, not on the help tour, and not on the load error screen, which stands in for the whole app.
- **Where it opens.** The Help button opens the tour at the page for the screen on show. A screen's help page is worked out from the tab and the place within the Trips tab, by `helpTopicFor` in `src/welcome/help.ts`.

  | Screen | Page it opens |
  |---|---|
  | Masterfile, and its archived view | Welcome to Baggage Control (the Masterfile page, which is also the first page) |
  | Trips list, New trip, Edit trip | Trips that fill themselves |
  | A trip's Packing tab and Bags tab, and Add to trip | Pack bag by bag |
  | A trip's Occasions tab and Tasks tab, and the Task library with its archived view | Occasions and tasks |
  | Settings and the import screens | Keep a backup |
  | Any other screen (today, the occasion item picker) | Welcome to Baggage Control, the first page |

- **The help tour.** Opened from the Help button, it shows the five explanatory pages, the four extra pages (below) and then the closing page, "Ready when you are", so ten pages in all, numbered "1 of 10" and so on. Every page has a Back button except the first, and a Close button. Close leaves the tour and changes nothing: it does not record the welcome screen as completed. Skip is only on first launch, since Close does its job here. The closing page follows rule 21: on a phone with no data it offers Use the example list, Import a backup and Start empty, and on a phone with data, and while that is still being checked, only Done. Done completes the welcome screen as before. The tour never offers the three choices to a phone that holds data, and a choice still writes only to a phone that is empty at that moment.
- **First launch.** A phone with no data that has not completed the welcome screen still starts with the six pages (the five explanatory pages and the closing page) and the three start choices, with Next and Skip as before. The first-launch tour has no extra pages and no Close. Like every tour page after the first, it has a Back button.
- **Staying put.** The app stays loaded but hidden behind the help tour. Close, and Done, return to the same screen with its search, filters, form entries and scroll position as they were. One of the start choices starts the app afresh, as it did before, since it replaces what the phone holds.
- **Settings.** How Baggage Control works opens the same tour as the Help button, at its first page, so Settings no longer has a separate version. Its text says the tour is also behind the question mark at the top of every screen.
- **The four extra pages.** They follow the five explanatory pages. Each has an illustration, a title and the text below, in this wording.

  | Title | Text | Illustration |
  |---|---|---|
  | Masterfile or trip | Changes in the Masterfile shape new trips, not ones you have already made. To change one trip, tap the item on that trip, and you can choose to update the Masterfile too. | A document linked to a suitcase |
  | Pack faster | Tap Select to remove or move several items at once, or remove a whole category from its heading. Undo is there for a few seconds if you change your mind. | A checklist with several rows selected |
  | Reuse a trip | Duplicate a past trip to start a new one with the same items, bags and occasions, all unticked and ready to pack. | Two overlapping suitcases |
  | Your categories | Add, rename or archive categories in Settings. A category can only be archived once it's empty, so move its items first with Select in the Masterfile. | A few labelled boxes |

- **Illustrations.** The four new drawings follow "Friend-ready", Illustrations: inline SVG made in code, the same frame, colours from `src/theme.ts` only (Soft Sage for the main shapes, Warm Sand, Sand Hairline and Pure White for the rest, Signature Olive only for small accents, and no Muted Terracotta, which stays the warning mark's alone), decorative and hidden from screen readers, with no text, and the same height, `illustrationHeight`. There are ten in all. The boxes' labels are drawn as shapes, not words.
- **Fitting on a screen.** Back, the page number and Close share one row, so a page is only one row taller than before. Every page of the tour, the last page with its three choices and Back and Close included, fits on an iPhone screen without scrolling.
- **Tests.** The logic is tested in `src/welcome/welcome.test.ts` (the pages, the buttons on each, the choices), `src/welcome/help.test.ts` (which page each screen opens, and which screens carry the Help button), `src/welcome/illustrations.test.ts`, `src/components/HelpButton.test.ts` and `src/components/WelcomeScreen.test.ts` (the markup), with the rule 8 tests in `src/rules/duplicate.test.ts` and `src/trips/categoryChangeStore.test.ts` and the numeric sort tests in `src/masterfile/itemOrder.test.ts` and `src/rules/alphabeticalLists.test.ts`. There is no DOM test setup yet (see Backlog), so tapping the button and the tour's buttons is checked by hand.

## Masterfile and tag behaviour

- **Search.** Ignores case and accents. Every word typed must appear in the item's name, in any order. An empty search matches everything.
- **Filters.** One category and one tag at a time, either can be left on "All". Search, category and tag combine: an item must pass every one that is set. The tag filter offers the two system tags and the active activity tags.
- **Lists.** Items are grouped in category order, and within a category alphabetically by name (rule 23). Empty categories are not shown. The archived view uses the same search, filters and order.
- **Adding and editing.** An item needs a name (up to 60 characters) and a category. A new item is default on, has no tags, and takes the next `order` at the end of its category, though it is listed alphabetically (rule 23). Moving an item to another category in the editor also gives it the next `order` at the end of that category. Answering Yes to the Masterfile question on a trip line (rule 22) uses this same editing.
- **Archiving.** Sets `archived`, never `deletedAt`. Restoring clears it and leaves every other field as it was. Archived items keep their tags and trip links (rule 13).
- **Select mode.** Bulk edit covers tags and categories only: add a tag, remove a tag, or move to another category. Actions apply only to selected items that are currently on screen, so a filter never changes items out of sight. Moved items take the next free `order` values at the end of the new category, in alphabetical order, and are listed alphabetically there (rule 23).
- **Tags.** Activity tags can be created, renamed and archived in Settings. A tag name must be unique ignoring case and accents, across all tags including system and archived ones. Archiving hides a tag from new choices (tagging, filtering and, later, trip setup) but items keep it, so restoring brings everything back. The two system tags are shown but cannot be edited or archived.
- **Categories.** Added, renamed, archived and restored in Settings (see "Friend-ready" and rule 20). Categories cannot be reordered in the app yet (see Backlog).

## Storage, offline and updates

- On launch, call `navigator.storage.persist()` and show the result in Settings.
- All app files are cached for offline use after the first visit.
- When a new version is available, show a small banner offering to reload. Never reload without the user tapping it.
- Check for a new version at launch and again whenever the app returns to the foreground.
- Settings shows a version label made at build time from the `package.json` version and the short commit hash, so an update can be confirmed at a glance.

## Export and import

- Export writes every record, including deleted ones, to one JSON file named `baggage-control-backup-YYYY-MM-DD.json`. Use the Web Share API with a file where supported, so iPhone offers Save to Files. Fall back to a download.
- The file format matches `seed.json`, with `format` set to `packing-app-backup` and a `version` number.
- Import reads a file chosen by the user, checks the format and version, shows the record counts, and asks for confirmation before replacing all data on the phone.
- Before an import replaces data, the app offers to export a backup of the current data first. The user can decline.
- Missing `createdAt`, `updatedAt` or `deletedAt` fields are filled on import. Missing IDs in records that reference each other are an error.
- A trip task without `addedByHand` is read as `false` on import.
- When the database is empty on first launch, the welcome screen shows first (see "Friend-ready"), and the Masterfile tab shows an import prompt while the phone holds no data.

## Backup file layout

`seed.json` and every export share one layout.

- Top-level fields are `format`, always `"packing-app-backup"`, and `version`, the number `1`. Then nine lists, always present even when empty: `categories`, `tags`, `masterItems`, `taskTemplates`, `trips`, `bags`, `tripItems`, `occasions` and `tripTasks`.
- Each record carries the fields listed for it under Records, plus `id`.
- `categories` records have `id`, `name`, `order` and `archived`. `seed.json` and the example list have no `archived` field on categories, and nor do files exported before the Friend-ready phase, so a missing `archived` is treated as `false`. Adding it does not change the format: `version` stays `1`.
- `tags` records have `id`, `name` and `kind` (`"system"` or `"activity"`). `seed.json` has no `archived` field on tags, so a missing `archived` is treated as `false`.
- `masterItems` records have `id`, `name`, `categoryId`, `order`, `tagIds`, `defaultOn`, `packLast`, `keepInCabin` and `archived`.
- `taskTemplates` records have `id`, `name`, `tagIds`, `order` and `archived`.
- `tripTasks` records carry `addedByHand`. A missing `addedByHand`, as in files exported before phase 7, is read as `false` on import. Adding it does not change the format: `version` stays `1`.
- In `seed.json`, `trips`, `bags`, `tripItems`, `occasions` and `tripTasks` are empty lists.
- `seed.json` leaves out `createdAt`, `updatedAt` and `deletedAt` on every record. Import fills them in.
- The two system tags always use the literal IDs `tag-flying` and `tag-borders`.
- Exports use the same layout, with every record carrying `createdAt`, `updatedAt` and `deletedAt`.
- The date of the last export (see phase 8) is not part of the layout. It is kept on the phone only, never written to a backup file and never read from one.

## Look

One fixed light theme with a standard text size. Touch targets at least 44 by 44 points. Mobile layout only.

- **Aesthetic.** Soft minimalism, quiet luxury, Mediterranean travel. Packing should feel like the beginning of the holiday, not another administrative task.
- **Colour.** Mostly Soft Ivory (`#F7F5EF`, app background) and Pure White (`#FFFFFF`, cards, inputs, sheets). Olive is used sparingly and on purpose.

  | Name | Value | Use |
  |---|---|---|
  | Signature Olive | `#626B46` | Primary buttons, active tab, brand identity |
  | Soft Sage | `#A6AD92` | Progress bars and decorative shapes only. Never text |
  | Warm Sand | `#DFD2BE` | Secondary cards, category backgrounds |
  | Soft Ivory | `#F7F5EF` | Main app background |
  | Pure White | `#FFFFFF` | Cards, inputs, elevated surfaces |
  | Deep Charcoal | `#30352D` | Primary text and headings |
  | Muted Terracotta | `#AA7057` | Warning fills, borders and icons. Never text |
  | Deep Terracotta | `#8F5A43` | Warning text (5.2:1 on ivory). Derived from Muted Terracotta for contrast |
  | Muted Charcoal | `#666B5E` | Secondary text (5.0:1 on ivory) |
  | Sand Hairline | `#E6DFD0` | Borders and dividers, a light tint of Warm Sand |

- **Typography.** Manrope throughout, bundled in `src/fonts/` (Latin and Latin Extended) so it works offline. Never loaded from Google Fonts or any other third-party host.
- **Voice.** Sophisticated, organised, reassuring, subtly witty. Like a stylish friend who travels often: an occasional dry line, never a joke in every message, and never at the cost of clarity in warnings or errors.
- **Where it lives.** All colours, fonts, radii, spacing, border widths and other sizes are in `src/theme.ts`. Nothing else hard-codes them. The only literals left in the styles are structural: 0, 100%, the 1px box that hides a visually-hidden control, and the data-driven width of a progress bar. The welcome screen's illustrations are drawn in their own SVG coordinates (the `viewBox`), which are not sizes on screen; their colours and their size on screen come from the theme.

## Phases

Build one phase per session. Stop at the end of the phase, commit, and describe how to test it on an iPhone. Status says Built for a phase that has been built.

| Phase | Scope | iPhone check | Status |
|---|---|---|---|
| 0 | Project setup, offline support, manifest and icon with the Baggage Control name, GitHub Actions deploy to Pages, `.gitignore` including `seed.json` | The app installs to the home screen and opens in flight mode | Built |
| 1 | Records and Dexie schema with sync fields, persistence request, import of `seed.json`, rule functions with tests for auto-fill, touched, trip changes, duplicate and counts | Import the seed and see 108 items survive closing the app | Built |
| 2 | Masterfile screen, search and filters, edit, archive and restore, bulk edit of tags and category, tag management | Add, edit and archive an item | Built |
| 3 | Trips list with progress, new trip with auto-fill and starter bags, trip edit with automatic updates, duplicate | Create a ski trip and a beach trip and compare them | Built |
| 4 | Packing tab with both views, ticking, hide toggle, counts, pack-last group, item sheet, Add to trip, to-buy filter, cabin warnings, Bags tab | Pack a test trip from start to finish | Built |
| 5 | Occasions tab and occasion items with labels | Add a wedding and find its items in both views | Built |
| 6 | Task library and trip tasks driven by tags and switches | Turn flying off and on and watch the tasks | Built |
| 7 | Export, full import screen, update banner, a version label in Settings, so an update can be confirmed at a glance | Export, delete the app, reinstall and restore | Built |
| 7b | Bulk actions on the Packing tab: select mode with Remove and Move to bag, removing a whole category group, and Undo | Select lines and remove them, then Undo. Move lines to the Cabin bag. Remove a whole category group, then Undo | Built |
| 8 | Restoring removed lines and tasks (rule 19), the last exported line in Settings, touch targets, empty states, error messages, final pass. Run `npm audit`: the report says which packages the warnings come from and whether any reach the published app, and only warnings that can be fixed without breaking changes are fixed | Use it for a real trip | Built |
| Housekeeping | A test gate in the GitHub Actions workflow (tests before every deploy, and a pull request runs tests and the build without deploying), an error screen in place of a blank page when the database cannot be opened or a screen fails to load or crashes, and version 1.0.0 with the rule that every change merged into main raises the version | Settings reads Version 1.0.0 followed by the commit hash, and a phone on the old version shows the update banner | Built |
| Friend-ready | The example list bundled with the app; the welcome screen with its illustrations, shown at launch on a phone with no data and from Settings, with Use the example list, Import a backup and Start empty on its last page only while the phone holds no data (rule 21); Use the example list in the Import section of Settings; adding, renaming, archiving and restoring categories in Settings, with archived categories hidden from every category chooser (rule 20); a 10-second database open timeout; version 1.1.0 | Settings reads Version 1.1.0. In a Safari tab, see the welcome screen, Start empty, then load the example list from Settings. In the home-screen app, reopen the welcome screen and see only Done. Add, rename, archive and restore a test category | Built |
| Category and order | Changing a line's category on a trip, marking it touched, with the Masterfile question for ordinary lines (rules 3, 20 and 22). Items listed alphabetically by name, ignoring case and accents, in the Masterfile, the archived view, Add to trip, the occasion item picker and both Packing tab views, one-offs mixed in (rule 23), with manual reordering of items taken out of the Backlog. Version 1.2.0 | Settings reads Version 1.2.0. A category in the Masterfile and on a trip is alphabetical, and a one-off added to a trip sorts in among the others. On a test trip, change Power bank to Documents and essentials, answer No, and see the Masterfile unchanged. Change Ski goggles to another category, answer Yes, and see the Masterfile follow while other trips stay as they were. Change a one-off line's category and see no question | Built |
| Help | A Help button on every full screen (rule 24). The welcome screen becomes a help tour that the button opens at the page for the screen, with Back from the second page, Close on every page when opened from the button, and four extra pages (Masterfile or trip, Pack faster, Reuse a trip, Your categories) before the closing page. How Baggage Control works in Settings opens the same tour. A duplicated line whose category differs from its master item's category is marked touched (rule 8). The shared item sort compares numbers by value (rule 23). Version 1.3.0 | Settings reads Version 1.3.0. Tap the Help button on each main screen and see the page it opens. Try Back and Close, and see the four new pages fit without scrolling. Open How Baggage Control works in Settings. In a Safari Private tab, see the first launch with only the original pages and the three start choices. Add two one-off items named "2 pairs" and "10 pairs" to a trip and see 2 pairs come first, then remove them | Built |

## Working rules

- **Version.** Every change merged into main raises the version in `package.json`: the middle number for a new feature, the last number for a fix. For example, 1.0.0 becomes 1.1.0 for a feature and 1.0.1 for a fix. `package-lock.json` carries the same version, so change both together (`npm version <number> --no-git-tag-version` does). The Settings version label shows the result, so an update can be confirmed at a glance.
- **Tests.** Every change merged into main passes `npm test` and `npm run build` first. The workflow enforces this (see "Checks and deployment").

## Out of scope

Sharing, other travellers, weight tracking, photos, return-trip mode, usage summary, purchase prices, due dates on tasks, dark mode.

## Backlog

Weather forecast display, weather-driven items, nights-based quantities, departure reminders, item photos, default bag placement, today highlight on occasions, sync between devices, check for new masterfile items when duplicating, bulk edit of flags (default on, pack last, keep in cabin) in select mode, recently deleted trips with a restore action, screen tests with a DOM test setup.

Swipe left to remove a line on the Packing tab

Reorder categories

Merge the example list into existing data instead of replacing it
