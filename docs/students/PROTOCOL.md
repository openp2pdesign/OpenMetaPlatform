# The protocol: from an idea to a product on your server

Six steps. Each ends with something you can show. Step 5 is optional.

| Step | You make | Who |
|---|---|---|
| 1. Brief | One page: [BRIEF-TEMPLATE.md](BRIEF-TEMPLATE.md) | You write it; your supervisor reads it. Send it to the maintainer if you think the platform lacks something. |
| 2. Prototype | A quick, throwaway version of the idea, in any tool | You |
| 3. Port | Your product, from [OpenMetaTemplate](https://github.com/openp2pdesign/OpenMetaTemplate), in your own repo: [PORTING-GUIDE.md](PORTING-GUIDE.md) | You |
| 4. Checks | `bin/check-product` passes, and every item of [CHECKLIST.md](CHECKLIST.md) | You |
| 5. Listing (optional) | An entry in the platform's list of products | You propose; the maintainer decides |
| 6. Run it | Your own instance, on your own server: [RUN-ON-YOUR-SERVER.md](RUN-ON-YOUR-SERVER.md) | You, with your institution's IT if needed |

**Who is who.**
- **You**, the student: you own your product, its repo, its data, its server and its research ethics.
- **Your supervisor**: agrees on the brief and on the research design (ethics approval, data management plan). Not involved in the code.
- **The maintainer** of OpenMetaPlatform, Massimo Menichinelli: maintains the platform, the contract and the template; answers issues about them; decides on listings. He does not review your code, host your product, run your server or handle your data.

## 1. Brief

Fill in [BRIEF-TEMPLATE.md](BRIEF-TEMPLATE.md) (copy the one in your product's repo: OpenMetaTemplate has it). One page. It fixes what a project is in your domain, how it is edited and drawn, what data you keep, and who uses it.

Write it before any code. Settle the data you collect and its ethics with your supervisor here, not after the first participants signed up.

If the brief needs something the platform doesn't have (see "What comes from the platform" in [PORTING-GUIDE.md](PORTING-GUIDE.md#what-comes-from-the-platform)), open an issue on the platform repo. Don't change the platform yourself.

## 2. Prototype

Make the idea visible fast: a plain HTML page with D3, a notebook, a React sketch, a paper mock-up. It may fake the data, skip accounts and keep everything in memory. It answers "is this the right thing to build?", not "how is it built?".

Keep it out of the product's repo, or in a `prototype/` folder you delete when the port is done.

## 3. Port

Rebuild the prototype as a product: start from OpenMetaTemplate ([quickstart](README.md#quickstart)), and follow [PORTING-GUIDE.md](PORTING-GUIDE.md). A prototype is ported, not copied: its pure logic and its drawing code can move over; its data handling, users and framework don't.

Rules that hold throughout (the template's `CLAUDE.md` lists them for AI assistants too):
- Blaze templates, not React or another UI framework.
- Don't change the platform: not its files, not its look, not its behaviour.
- On the server, database calls are async (`findOneAsync`, `updateAsync`...).
- Every write goes through a Meteor method that checks the user's rights (`editProject` does it for you).
- Ask before adding an npm dependency (your supervisor, or yourself: is it worth it?), and keep `package-lock.json` in step.
- Never commit `.env`, keys or passwords.

## 4. Checks

Run `bin/check-product` in the platform repo with your product in the slot, and go through [CHECKLIST.md](CHECKLIST.md). Write down what you checked, how, and what you only read: your thesis will need it.

## 5. Listing (optional)

The platform repo keeps a list of approved products: `docs/products.json`, shown in the [platform's README](../../README.md#products). Being listed means people can find your product and see that it was checked against a contract version. **Listing is optional. It merges no code into the platform, and hosts nothing**: your product stays in your repo and runs on your server.

- Only the maintainer approves and adds entries. Nothing is listed before approval.
- Propose your product in one of two ways:
  - an **issue** on the platform repo, with the "Product listing" issue template; or
  - a **pull request** that adds your entry to `docs/products.json` and the README's list. Use the listing PR template (add `?template=product-listing.md` to the URL of the compare page): its checklist is [CHECKLIST.md](CHECKLIST.md).
- The maintainer may ask for changes, then merges (or adds the entry himself, for an issue). The entry has: `name`, `repo` (a public git URL), `ref` (the tag or branch that was checked), `contract` (the platform version, e.g. `"0.4"`), `maintainer` (you), `status` and `mark` (shown in the README's Products table too). `node docs/check-products.mjs` checks the file, the table, and the platform's own `platform.json`.
- Keep your entry true: when you stop maintaining the product, say so (a PR setting `status` to `unmaintained` or `archived`).

## 6. Run it on your own server

Your product goes online as your own instance: your server, your domain, your database, your backups. Read [RUN-ON-YOUR-SERVER.md](RUN-ON-YOUR-SERVER.md) in full before you invite anyone, and check with your institution's IT and data protection office where research data may be stored.

## Licence

**This is not legal advice. Check your institution's IP rules** (who owns software written during your doctorate, and what you may publish) before you choose.

- The platform is licensed under the **AGPL-3.0**. A running instance serves your product together with the platform, as one program. So your product's licence must be **compatible with the AGPL-3.0**.
- **A product built from OpenMetaTemplate**: you choose its licence. The template is MIT, and MIT is the default: keep its `LICENSE` (with your name and year added) unless you have a reason to change. Any licence compatible with the AGPL-3.0 is fine: MIT, BSD, Apache-2.0, LGPL-3.0, GPL-3.0, AGPL-3.0. GPL-2.0-only is not.
- **A product built from OpenMetaDesign's product code** (any of its files, changed or not) must be **AGPL-3.0**, as OpenMetaDesign is.
- Write the licence as an SPDX identifier in `product.json` (`"license": "MIT"`), and its text in `LICENSE`. Third-party files you add (fonts, icons, libraries) keep their own licences: list them in your README. See the [contract, section 9](../platform/PRODUCT-CONTRACT.md#9-licence).
- Whatever the licence: the AGPL-3.0 asks that the users of a running instance can get its source code. Keep your product's repo public (or give the source to your users on request), and say in your README which platform version it runs on.
