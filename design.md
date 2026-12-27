# Literalo "your product management helper" - Design

## Vision

Literalo guides an idea to a shipped feature. Each stage has a gate and always shows the next step:

- **Idea** — the agent asks the missing questions: who it is for, why, and what is out of scope.
- **Spec** — it moves on only with acceptance criteria that the user approved.
- **Tickets** — the agent splits the feature, and each ticket says how it will be checked.
- **Review** — the user sees evidence such as test results, screenshots and the commit, not just "done".
- **Shipped** — what was learned goes back into the project's guidelines for the next feature.

## Features

Every page has its own address and shows its place as breadcrumbs: Projects, the project, the section and the record.

Project, feature, ticket and discussion lists support up to five simultaneous searches. A record matches when any search matches, and each search's matches are highlighted in its own color. Ticket lists can narrow searches to a selected ticket field.

### Projects

Each project may have an Owner selected from verified workspace accounts. The project stores the account's stable ID, not user-entered text.

### Accounts

The administrator can create accounts for people, who choose their own password with a link that works once. Users can upload an avatar. With an account sync key, users, passwords, passkeys, service accounts and avatars are shared between installations through the external database.

### Settings

A Settings page with tabs holds everything about managing access and the server: accounts and agent self-registration for every user, and email and sync for the administrator. The account list holds people, service accounts and agents together. The user's own page holds only the profile, passkeys, password and sign-out.

### Agents

Agents read what a board means, not how it looks: its texts, frames, cards, tables, connections and mind maps, with IDs to ask for more. People and agents react to objects with emojis.

Agents register through MCP after a person approves them, or with a registration token. They keep one account across sessions and harnesses, even when a harness has no memory. Records always show which person or agent created and last changed them. Access can end, authorship does not.

The executable also teaches agents. One command installs skills for all common agents, which explain how to find and record work, and how to turn the specification files of a repository into a product with features, tickets and discussions.

What not everybody needs is a plugin. Bundled plugins and those of the administrator use one small interface, and are turned on and off in the settings while Literalo runs.

Specs in a repository and records in Literalo are two views of the same product. The bundled plugin Spec sync carries changes between them one by one. A person sees each difference first, decides when both sides changed, and commits.

### Resilience

Literalo stays available when a client floods it, and a crash loses no saved change. After an unexpected end it offers to recover unsynced changes, or everything when no external database is set up.

### Project Portfolio

The page of a project is for reading first. Each value is edited in its place and saves by itself, without a dialog. A project is deleted with everything in it after its name is typed again. Agents need a separate permission for this.

#### Project Portfolio Dashboard structure

Accessible from the top menu. The dashboard that provides info about:

- The Projects dashboard can filter projects by a selected project field and search matching values.
- Product
  * name
  * description
  * category
  * type (open source, properitry internal tool, SAAS, paid app)
  * license
  * tags
  * latest alpha (canary), beta, stable, lts version
  * logotype
  * pictures (screenshots, thumbnails)
  * Style guide with primary and secondary color pickers, repeatable brand colors and text fonts with name and source
  * brandbook
  * Project locations (where product project can be open, files)
    * can be list of repo links like github
    * can be local computer paths where is stored
  * Governance summary (if plugin enabled, tbd in future)
    * Used assets with licenses
    * Used libraries with licenses
  * Costs summary (if plugin enabled, tbd in future)
    * total value of the product in all currencies
    * budget
    * total spent time on it and money (tokens in AI, money)
  * Market summary
    * TO BE DEFINED SOON

It's default page if embedded binary started in the project dir, if not then `Projects` page.

### Assets

The portfolio leads to the assets of the product: pictures, icons, fonts and documents. They are uploaded, fetched from a URL or imported from a ZIP file, and each keeps its license, author, source and origin. Assets with incomplete rights are marked.

3D models in the usual formats are assets too, alone or as a ZIP file with their pictures. They are looked at from all sides or by walking through them, in 3D, as the layout of their textures, or both. Each channel of a material, the geometry and its lines are inspected on their own, and parts are moved apart.

Pictures are looked at closely: zoomed up to single pixels, turned, compared with other brightness or colors, and measured with a grid. The page tells what the file knows about itself, such as resolution, color mode, camera and place, and lists the layers of vector pictures. None of this changes the file.

Decision records lie next to the diagrams, because why something is built a certain way belongs to how it is built. PDF and Markdown are read on the page. A PDF is searched, leafed through by its contents, presented and printed there, so nobody needs another program for it. A PDF with a password opens after it was entered, also on a board, and its pages never get into a saved illustration. Chips narrow a list down to the kinds that a person wants to see.

In the Illustration Designer people draw freely, and a correction model in the browser turns drawings into the figures, letters and signs they enabled. The designer is an endless board with shapes, notes, text, connectors and frames. Every correction can be changed later. Tables compare options and hold plans; their rows and columns are dragged to another place, separated, sorted, merged and colored. Their text has a look for the whole table, a column or a cell, and long text is wrapped, broken, trimmed, cut or made smaller. Copied lists become many sticky notes at once, or a stack that gives them one by one. Free icon sets and components for AWS, Google Cloud, Azure, Kubernetes, protocols, sign-in, patterns, devices and any architecture are at hand, with captions on colored ribbons. Pictures come from the assets, a web address, the clipboard or a file, and new ones become assets. PDF documents lie on the board like pictures: people turn their pages, read or present them, and lay out pages to write on them. Interface components such as forms, tables and dialogs are real HTML drawn into the canvas. Cards hold own content or stand for a feature, a task or a story, with labels, tags, status, time, assignee and owner. Connected cards follow their ticket or feature. Mind maps arrange topics by themselves in many ways, hold notes, symbols, tasks, connections and groups, can be presented step by step, and are exchanged with other programs as files. Objects have labels and authors, are aligned, grouped and clustered by what they have in common, and can link to web pages. A format such as logo or diagram shows its boundary and sets the size of the picture. A board is presented to others on the full screen: its frames like slides in an order of one's own, or all or some of its objects one after another. Illustrations are saved as SVG assets and can be edited again.

The Architecture section of the portfolio groups the diagrams that explain how the product is built: design, C4 model, behavior, data, infrastructure and other, including custom types. A diagram is an asset with a type. Pictures, PDF and text sources such as Mermaid or PlantUML are accepted.

### Features Portfolio

Each feature has its own page with its current state, connected tickets and history. Editing a value corrects the current state. Recording a change sets a new state together with a git commit and a note, and adds a point to a timeline that shows when and how often the feature changed.

#### Features Portfolio Dashboard structure

Accessible from the top menu. Grid view of cards, each represents the **feature**, and each one contians:

* Feature name
* Feature version
* Feature description
* Last change: git commit
* Progress of the connected tickets
* Feature category
* Feature tags
* Since: {{app_version(s)}} or Release planned {{app_version(s)}}
* Mentioned in: {{ticket_ids..}}
* Developed in: {{ticket_id}} ({{status: finalized,in_development etc}})
* Availability: Always, Toggleable, Restricted, A/B Tests (multiple options possible)
* State: Stable, Experimental,

Default sorting: by latests
All also all filters

### Tickets

#### Tickets dashboard structure

Accessible from the top menu. It's a dashboards of boards, can be Kanban board with ticket list. Tickets are dragged between statuses. Their fields can be selected and copied.

#### Ticket page

A track of all stages with the next step as a button, the texts of the ticket, its details beside them, and comments of people and agents. Everything is edited in its place.

#### Ticket statuses

* Archived (No longer point of interest, but let's keep the data for future),
* Abandoned (work began and was given up). Not on the board, only in the list,
* Canceled (it was decided not to do this). Not on the board, only in the list,
* Draft (in this area in could be created from the **discussions** or from the notes by LLM or by the user, ticket that canbe real or end up just ad exportable idea), In Study (ticket has potential to be real, LLm can cocnduct research to find best approaches, materials before starting development, etc),
* Prepared (Ready for development),
* Developing (in development),
* Developed (can be with sublabel: PoC ready, MvP Ready, Spike Ready, MMP (Minimum Marketable Product) / MLP (Minimum Lovable Product), Prototype Ready, Fully Beaked)
* Testing
* Review
* Merged
* Released

#### Ticket labels

* Shiped: {{release-tag}}

#### Ticket template

```md
# {{ticket_title}}

## Acceptance criteria

{{acceptance_criteria_bullet_points}}

## Comprehensive description

{{comprehensive_bullet_points}}

## Plan

{{plan_bullet_points}}

## Limitations

### Usage

{{usage_limitations_bullet_points}}

### Platform/Compatibility

{{compatibility_limitations_bullet_points}}

## Tradeoffs

{{tradeiffs_bullet_points}}
```

#### Ticket info page structure

### Discussions

#### Discussions Dashboard structure

Accessible from the top menu. Looks like a forum, where LLM or user can create **threads**, then comment them and upload even materials and create from it ticket. A thread is a general one, a feature proposal, an issue, a migration consideration, a market analysis or technology research. Each type has its own icon and color.

Open a thread to read it and reply inline. Thread bodies and replies support Markdown with a preview while composing.

### Accounts

The local administrator owns the original workspace. Registered members have private workspaces. Support email verification, password recovery, passkeys, Google sign-in and configured OpenID Connect SSO. See [account spec](specs/007-accounts.md).
