# Product brief: how to fill it in

The brief is one page that says what your product is, before any code. The form to fill in is `BRIEF-TEMPLATE.md` in your product's repo (OpenMetaTemplate has it; copy it as `BRIEF.md`). This page explains each section and fills it in for OpenMetaTemplate, as an example.

Keep it to one page. Short sentences, lists. If a section doesn't fit, the product is probably two products.

## The sections

| Section | Answer | Why the platform needs it |
|---|---|---|
| **1. Domain** | Which field, which practice, which research question. One paragraph. | Nothing in the code: it is for your readers. |
| **2. What a project is** | The thing people make together, in your domain's words. Its parts and how they relate. | The platform's project has a title, a description, a release, a licence, users and versions. Everything else is yours: your project fields (and collections, if parts have a life of their own). |
| **3. How it is edited** | The actions people take (add, move, link, rate...). Who may take them. What counts as one change. | Each action is an item operation or a method; each one is a version in the history (quick saves of one field by one person merge into one). Something that shouldn't make a version (a view setting) is not an edit. |
| **4. How it is visualised** | The main view (above the tabs) and the tabs. Sketch them. What is drawn with what (D3, a table, a map). | `projectPage.visualization` and `projectPage.tabs` in `client.js` ([contract, section 4](../platform/PRODUCT-CONTRACT.md#4-client-clientjs)). |
| **5. Data model** | The fields of a project, each with its type, required or optional; the collections, if any, and what links them to the project. | Your schemas (`projectFields`, your collections). Decide early: data in the project document, or in collections ([contract, section 3](../platform/PRODUCT-CONTRACT.md#3-the-project)). |
| **6. Users** | Who uses it (roles, number, skills). Who creates projects, who is invited. What an admin does. | The platform has three roles per project: owner, invited user, admin. Anything finer is a new requirement: say so. |
| **7. Data collected and ethics** | Every piece of personal data kept (accounts, comments, edit history, chat, logs, surveys). Where it is stored. Who sees it. How long it is kept. Consent. Your ethics approval and data management plan. | The platform keeps accounts (username, email, name), every version of every project with who made it, discussions, chat messages and edit statistics. You are responsible for all of it on your server. |

## Example: OpenMetaTemplate

1. **Domain.** None: a minimal product that shows how a product is made.
2. **What a project is.** A list of notes, each with a title and a text.
3. **How it is edited.** Its editors (owner, invited users, admins) add, change and delete notes in the Details tab. Each of these is one version. Each note has its own chat.
4. **How it is visualised.** No main view. A Notes tab lists the notes, with a hint above them that admins set on the Admin page.
5. **Data model.** One project field, `tplNotes`: an array of `{ id, title, text }`, title and text optional, at most 200 and 10,000 characters, declared as the items `notes`. One setting, `tplNotesHint`: text, public. No collections.
6. **Users.** Anyone who signs up can create a project and invite others by username.
7. **Data collected and ethics.** What the platform keeps (accounts, versions, discussions, chat, statistics), plus the notes. No survey, no tracking.
