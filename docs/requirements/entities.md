# Creating and editing entities

The format defines people, places, organizations, states and languages, and the app loads and shows them, but it can't create, edit or delete them. Only articles, events, calendars and bodies have commands.

- **Commands** such as `person.create` and `place.addParent`, with their editors.
- **Reserved types.** Organizations, states and languages have a name and an article, and can be participants, but have no fields of their own yet.
- **Stubs.** Committing an event that names people or places that don't exist asks for confirmation (`createStubs`), then creates them.
- **Deleting an entity that has an article** asks (`orphanArticle`): delete the article too, keep it as a generic article under the entity's name and aliases, or cancel. (Deleting an event or a body already keeps the article as a generic one, without asking.)
- **A new person** gets a birth and a death event ([events](./events.md#births-and-deaths)).
