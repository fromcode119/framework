# Changelog

All notable changes to the Fromcode framework, one section per release, newest first.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/). Every section is built from
the commits between two release tags (`npm run changelog:write`), and the build fails a release whose
version has no section (`npm run check:changelog`). To say more about a change, say it in the PR title.

## [0.2.992] - 2027-01-02

### Fixed

- An email is no longer lost when the mail provider has closed the connection it was about to leave on: it goes again
  at once on a new one. Only a message the provider had not yet accepted is sent again, so nobody gets it twice.

## [0.2.991] - 2027-01-01

### Added

- The kit has an item list: a short row per item with its picture and words, moved by its handle, the arrow keys or the
  menu. Pressing a row opens the item, under a line that leads back and to the items beside it.
- The kit has a picture field: how the file looks, its name and where it comes from, and one button to change it.
- The kit has a link field: a page is found by its name, and an address, an email or a phone number can be written.
- The kit has a language button inside a text field, for text written in more than one language.
- `context.collections.publicPages()` answers the title and address of every public page of the site.

## [0.2.990] - 2027-01-01

### Added

- A site sold on a plan can be archived once it has been closed for a number of days, set beside "Close the site when its
  plan ends". Everything on it is kept: it leaves the running sites, its address answers with the closed page, and a
  plan taken again brings it back as it was. The site's form says when it was closed and when it was archived.
- The owner of an archived site can still sign in to the customers' console and take a plan there.

### Fixed

- A console whose chosen site was suspended or archived asks for a site again, instead of refusing every page.

## [0.2.989] - 2027-01-01

### Added

- The console's search finds the features of "Who sees what" by name; choosing one opens its panel.

### Fixed

- The console's searches (the big one, the menu's, the site switcher's and the list of features) find a name by its
  words in any order. A person is found by name and surname together.
- A console opened right after an update no longer shows text keys in place of an extension's words: the missing texts
  are left blank, asked for again and filled in without a reload.
- The language button in a field no longer covers the end of its text or the mark of a refused value.

## [0.2.988] - 2027-01-01

### Added

- The kit has a file list: a row per file with its size and limit, "Replace", a menu for the rest, and a place to drop
  new files or add a link. An upload shows how far it is, and says why when a file does not arrive.
- The kit has a limit field: "No limit" or "Limited" with a number and its unit. A number field takes it with
  `admin.component: 'LimitField'`, and states its unit and the stored value that means no limit.
- A file in a buyer's account can carry a line of its own (how many downloads are left), and is listed without a button
  when it cannot be opened. The list is asked again after a download.

### Fixed

- A file over the upload size is refused with its size limit, not with "An unexpected error occurred".
- Choosing a row in a select gives the focus back to the field.

## [0.2.987] - 2027-01-01

### Added

- Settings → Who sees what: a feature can be open to a part of everybody (5, 10, 25, 50 or 75 percent). Raising the part only
  adds people. The same account is on the same side on every device; a signed-out visitor takes part only after agreeing in
  the site's consent banner, and everybody else sees the usual site.
- Settings → Who sees what: a comparison of two variants. Half of the people see the feature and half do not, the site counts
  how many in each half reach a chosen goal, and the result names the better variant only when enough people were counted.
  How many that is, and about how long it takes, is said before it starts.
- Extensions: a feature may name its two variants (`variants`), `FeatureGate` draws the other one (`without`),
  `context.features.reached(goal)` reports a goal, and the capabilities `feature.goals` and `visitor.consent` say what can be
  counted and that the site asks for consent.

### Fixed

- A list without a search box can be used with the arrow keys from its field.

## [0.2.986] - 2027-01-01

### Fixed

- Short links in the messages a site sends (`/r/<code>`) are on the site's own domain. A site with an api host of its own
  sent them as `https://api.example.com/r/<code>`. Links sent before keep working.

## [0.2.985] - 2027-01-01

### Fixed

- An extension updated without a restart knows the features its new version declares. Until the next restart its routes
  that named one answered with an error, and it could not hand over a choice it used to keep itself.

## [0.2.984] - 2027-01-01

### Added

- Settings → Who sees what: every feature an extension or the framework declares can be open to nobody, to chosen people,
  to people with a role, to a group an extension offers, or to everyone. The same choice stands beside the feature in the
  settings of its extension. The rule is kept per site.
- Extensions declare features in their manifest (`features`) and name one on a route, page, slot, account section or block.
  A feature that is closed for somebody is left out of the menu and the page, and its data is refused as well.
- `context.features` lets an extension ask who a feature is open to and hand over a choice it used to keep itself.

## [0.2.983] - 2027-01-01

### Added

- The admin kit has a status card: how one thing is right now as the largest words on the page, one thing to do about
  it, and the steps of the work while it runs.

### Changed

- System updates opens with one card that says whether the platform is up to date, which new version there is and what
  it changes, or which step its installation is at. Both automatic update switches are one short list under it.
- A plugin update that waits for approval is listed there with what it asks for, and is approved in place. One that
  could not be installed is listed with the reason.
- The dashboard's question about the usage report is one line, with a link to what exactly is sent.

## [0.2.982] - 2027-01-01

### Changed

- A sign-in link sent by email signs in only an account whose owner has not chosen a password yet. Once there is a
  password, the link leads to the sign-in page and from there on to the page it was for.
- An account opened from an email address alone sets its first password without being asked for a current one.

### Fixed

- Starting a throwaway stack under a name already in use no longer removes the running stack.

## [0.2.981] - 2027-01-01

### Changed

- The setup wizard asks about the usage report, and the switch starts turned on: once a day a new installation sends a
  random id, versions, database, operating system, number of sites and plugin names. It never sends an address, a user
  or content, and nothing is sent before the wizard is finished. Settings → General shows the exact report and turns it off.
- An installation set up before this release keeps its switch as it is. If the report is off, the platform dashboard asks
  once whether to turn it on.

## [0.2.980] - 2027-01-01

### Changed

- The console's site menu stays short however many sites there are: a search, the sites opened last, and "All sites",
  which opens the full list in the same place. A site no longer stands in two groups at once. The search looks through
  every site from either view, the ones at a path or a subdomain included.

## [0.2.979] - 2026-12-31

### Fixed

- A file downloaded in the console comes from the site its page was opened for. After another tab switched the
  console to a different site, the media library answered "Media not found" for the files it was showing. The
  same holds for a file an extension's page downloads.
- A record shows the rows of a list field by their first text when they have no title or name. It showed a dash, as if
  nothing were filled in.
- A field that holds a private file shows the picture and its name. It showed only the file's number.
- A picture uploaded as private keeps its full size. It was shrunk to 1600 pixels like a picture for a page, so an
  original meant for print could not be kept in the library. Made public later, it is shrunk as before.
- An uploaded picture always loses the data written beside the image (place, device, notes). One that was already small
  kept it.

## [0.2.978] - 2026-12-31

### Changed

- The console's site menu lists main sites only, one line each. The sites at a main site's paths and subdomains, and
  the workspaces it sold, open from its line, with their number beside it. The search still finds every site.

## [0.2.977] - 2026-12-31

### Fixed

- A button pressed while an account or sign-in page is still loading takes effect once the page is ready. The press was
  lost when the browser drew the page anew instead of taking over the one the server sent.
- Words typed into such a page while it loads stay on screen until it is ready.

## [0.2.976] - 2026-12-31

### Fixed

- A private file in the media library can be downloaded from its menu by a signed-in admin, and it is saved under its
  own name. It still has no public address.

### Security

- A stored file opened from the console is shown in a sandbox, and a page or a drawing is downloaded instead of opened.
- Cleaning an uploaded SVG also removes scripts written with a namespace prefix.

## [0.2.975] - 2026-12-31

### Added

- Two new parts for the console's screens: a value that changes on dates, drawn with what holds now, what comes next
  and a strip of the days; and a choice of days with one calendar for the first and the last one.
- A side panel can say in a sentence what saving will do. The sentence stays in view above the buttons.

### Fixed

- The date picker in the console keeps its columns: the days of the week no longer run together.

## [0.2.974] - 2026-12-30

### Fixed

- Beside the assistant's card stands the record it is about, also on a server where another extension keeps records of
  the same kind. The assistant knows only the collections of the extensions the site runs.
- An action is no longer compared "now" and "will be" on a page of the site it does not change.

## [0.2.973] - 2026-12-30

### Added

- The assistant in the console works with the tools the active extensions offer over MCP, within the rights of the
  signed-in person. Something it prepares through one is shown as a card with the record's name, and is carried out
  only when the person presses save.
- It counts the records that hold a given value over the whole collection.

### Fixed

- A change saved while another answer was being written no longer comes back as waiting, and a double press carries it
  out once.
- A key reaches the assistant's tools only over MCP, where its own list of tools applies.

## [0.2.972] - 2026-12-30

### Fixed

- Asked which records lack something, the assistant goes through all of them instead of the first dozen, and says so
  when it has seen only a part.

## [0.2.971] - 2026-12-30

### Fixed

- The assistant works with Google Gemini: it asks for the answer in the form it reads, tries again when Google is
  busy, and starts on a model that new keys may use. The key is no longer part of the request's address.
- With any model, an answer that arrives broken is asked for again instead of being shown to the person.

## [0.2.970] - 2026-12-30

### Fixed

- A file uploaded with a name in Cyrillic, Greek or any other script keeps that name in the media library and in the
  downloads made from it, instead of turning into unreadable characters.

## [0.2.969] - 2026-12-29

### Added

- A theme uploaded for one site is drawn on the server like any other: its pages arrive with their content instead of
  empty. Every theme, the platform's or a site's, is drawn in a closed process of its own with the same limits, and a
  site's theme is refused where that process could not be closed off.

### Fixed

- A theme that hangs or is replaced costs only its own site: the others go on being drawn and started meanwhile.
- What a replaced or stopped extension left behind goes with it: its processes, and its files, deleted beside the
  process that starts the others.
- The disk and memory limits of an extension count everything it keeps, whatever it moves, renames or runs meanwhile,
  and no extension can wake or hold up the processes of another.

## [0.2.968] - 2026-12-29

### Fixed

- A message in the console no longer covers the Cancel and Save buttons of an open drawer: it stands above them.

## [0.2.967] - 2026-12-29

### Fixed

- A component in a record page's slot receives `reloadRecord`, as a field component does: after an action of its own
  saved something, the record shows it without counting as an unsaved change.

## [0.2.966] - 2026-12-29

### Changed

- My account lists a section once the person has something in it, instead of leading to a row of empty pages. A section
  declares it (`whenFilled`) and its summary says when it is empty. Its own address still opens it, and a list that could
  not be read keeps its entry. The menu is right in the page the server sends.

### Added

- "Add to your profile" on the account overview offers the empty sections a person can start themselves (`invite`).
- A page record declared for the section `*` is read on every section of the account.

## [0.2.965] - 2026-12-29

### Changed

- Times on the platform's own pages (emails, an email, a job's runs) name their time zone, since a site's pages show the site's.
- The edge relay sends the first part of a page in one go.

### Fixed

- A list that is still being read says so. A table or card list with no rows yet was blank, which on a slow connection
  looked like a page that had failed.
- The groups of a grouped list follow the order their own list opens on. The second chapter could stand before the first.
- On a narrow screen a yes/no value drawn by its own cell no longer has the switch's name in front of it ("Active Expired").

## [0.2.964] - 2026-12-28

### Fixed

- Two releases close together no longer leave the second one waiting for up to half an hour. The updater that had just handed
  over to its successor ended, was started again by Docker, began the next version and was stopped in the middle of it, with
  the folder still marked as being deployed to.

## [0.2.963] - 2026-12-28

### Added

- Somebody whose sign-in provider gives no email address (Facebook does this for some profiles) is asked for one on the
  site's own page, `/your-email/<provider>`, instead of being turned away. Six digits go to the address they type; typed
  back on the same page, they sign the person in, to the account that already has the address or to a new one. A code
  works for ten minutes and five tries. Its email is in the email catalog as "Sign-in code".

## [0.2.962] - 2026-12-28

### Added

- Leaving a page of the console with something unsaved on it asks first: a menu item, a link, the browser's Back or closing
  the tab. A half-written record used to be lost without a word.
- The platform's list of emails names the site each message was sent for.
- A trend chart that draws money beside counts can say each series' peak in its own words.
- An extension that runs isolated can report what needs attention on the dashboard, and is asked only on the sites that run it.
- A column of a recorded table can name the component that draws it, as a list's column does, so an amount reads in its currency.

### Changed

- The platform's email page says that it holds the mail of the platform and of its sites, as it does.

### Fixed

- Panels that extensions add to the same place of a page keep one order. It followed whichever file loaded first, so a page
  could be drawn differently on every visit.

## [0.2.961] - 2026-12-28

### Fixed

- A phone number in brackets, `(414) 555-0188`, on a site that hides its contact details from harvesters shows its brackets
  the right way round from the first moment. They stood turned around until the page's script had run.
- A page whose only contact detail is a phone link with a number in local form has it hidden from harvesters too. It was
  hidden only on pages that also carried an email address or an international number.
- The words of a phone link that hold an apostrophe or an ampersand read as written on such a site, not as HTML codes.

## [0.2.960] - 2026-12-28

### Added

- A site shown under a path of another site's domain (`example.com/de`) needs no domain of its own: leave its primary
  host empty and it opens at its public address only. The console, sign-in, previews, monitoring and keys files name
  such a site by that address.

### Fixed

- A console path is refused on a site shown under a path of another site, where the console opened as an empty page.

## [0.2.959] - 2026-12-28

### Fixed

- The "Continue with Google / Apple" buttons are there at once on a site whose sign-in and sign-up pages are
  its own pages. They arrived seconds after the form and pushed it down.
- The sample text in the sign-in fields is lighter than typed text from the first moment.

## [0.2.958] - 2026-12-28

### Fixed

- "Hide email addresses and phone numbers from harvesters" covers the page's styles too: a theme's contact address is
  also one of its variables, and was printed openly there.

## [0.2.957] - 2026-12-28

### Fixed

- "Hide email addresses and phone numbers from harvesters" does what its switch shows on a site that never set it: the
  console showed it on, by the platform's value, while the site's pages still carried the addresses openly.

## [0.2.956] - 2026-12-28

### Fixed

- The sign-in, sign-up and account pages are drawn once. The form used to be thrown away and drawn again while the page
  started, so it flashed and lost what had been typed; it also rose into view, now it is there at once, and its button
  is no longer pale for the first moments.
- What was typed while a page was still starting is put back on pages the browser draws anew, too.

## [0.2.955] - 2026-12-28

### Fixed

- A name in Bulgarian, Greek or another Cyrillic alphabet gives an address in Latin letters: "Покриви Иванов" is
  `pokrivi-ivanov`. Nothing was left of it before, so a new workspace took its address from the email instead.

## [0.2.954] - 2026-12-28

### Added

- After a first sign-in with Google, Apple or another provider, a page asks for the phone and birth date the site's
  sign-up form asks for. It can be skipped where both are optional, and it does not come back once answered or skipped.
- A phone number is typed beside its country's code, which starts on the site's own country; the list is searched by
  name or code, and a pasted number brings its own. A birth date is typed in one box or picked by year, month and day.
  Sign-up, the page after a provider sign-in and the profile share both.

### Changed

- The Google, Apple and Facebook buttons follow each provider's own rules for colours, mark and typeface, with their
  dark versions for a theme to set on a dark card.

### Fixed

- A test stack with the native storefront starts on Apple machines: what is built for it matches the image it runs in.
## [0.2.953] - 2026-12-28

### Fixed

- The text version of a page, the one AI assistants read, writes a comparison drawn with boxes as a table; its column
  names used to run into one word. Contact details a site hides from harvesters are put back the right way round there:
  they were read backwards. An email keeps its @ in words, so there is still no address for a harvester to pick up.
  A price paid by the month or year says so.

## [0.2.951] - 2026-12-28

### Fixed

- An address taken off a site also leaves the platform's trusted domains and platform domain, which no screen shows
  once there are sites. An address on another domain stayed trusted there after it pointed to somebody else's server.
  Updating clears what earlier removals left behind; an address a site or the platform still uses stays, and so do a
  site's own trusted domains in its General settings. Addresses below a domain a site serves are trusted as before.

## [0.2.950] - 2026-12-28

### Fixed

- The site menu marks the console a workspace is really open in. Opened with "Open this site", it marked the workspace's
  own console while the default one was on screen, and choosing the marked row did nothing.

## [0.2.949] - 2026-12-28

### Fixed

- Removing an address from a site no longer strands its certificate: the site it was stored for can remove it from its
  own Certificates screen. The button did nothing before, and a refused removal now says so.
- The warning that an automatic certificate is running out says why the renewal is not happening and what to do. It
  asked for an upload, which an automatic certificate never needs.
- An action the api answers without a body is read as done in the admin instead of as unreadable JSON.

## [0.2.948] - 2026-12-28

### Fixed

- A page's text for AI agents keeps the words of a button that opens a text, so a question is read with its answer.
- Search engines are asked to leave out the pages that are only a step of signing in (a forgotten password, a confirmed
  address, the account) and the pages a plugin creates only for the links in its emails.
- Google's own testing tools see a page as its crawler does: they are not sent through a circle's shared sign-in.

## [0.2.947] - 2026-12-27

### Fixed

- Somebody signed in on a site shown under a path of another site's address (`example.com/de`) is known on the other
  sites of its circle too. Browsers refused the one-time cookie that carries the sign-in across, so every site asked
  again, and a first visit left `fc_circle=1` in the address.

## [0.2.946] - 2026-12-27

### Added

- An app keeps its people signed in while they use it: `POST /auth/sessions/renew` lets the app's own session last
  longer. Signing out, signing out everywhere, a new password, an operator ending it and a deleted account still end
  it at once. A website's or the console's session is never renewed.
- Whoever signs in to an app is a customer there, an administrator too, as on the website, and an app's session never
  opens the console, nor is it exchanged for one or for an API key.
- Settings → Security → App Session Duration: how long a person stays signed in to an app without using it, up to a
  year. Empty, it follows the login session duration.

## [0.2.945] - 2026-12-27

### Added

- **admin**: why records were kept is worded in the reader's language too
- **admin**: an extension's screen can name the platform itself
- **admin**: personal data says which plugin declared it, by name, and why a choice is not in force (0.2.945)

## [0.2.944] - 2026-12-27

### Added

- **admin**: a table inside a record's card, saves over the record as it is now, Escape closes one layer (0.2.944) ([#2256](https://github.com/fromcode119/framework/pull/2256))

## [0.2.943] - 2026-12-27

### Fixed

- **sites**: the browser calls a site's own api under the site's path (0.2.943) ([#2255](https://github.com/fromcode119/framework/pull/2255))

## [0.2.942] - 2026-12-27

### Added

- **admin**: the kit folds, ranks, totals and removes, so screens stop drawing their own (0.2.942) ([#2254](https://github.com/fromcode119/framework/pull/2254))

## [0.2.941] - 2026-12-27

### Added

- **sites**: sites under one address share its sign-in return and its notices (0.2.941) ([#2253](https://github.com/fromcode119/framework/pull/2253))

## [0.2.940] - 2026-12-27

### Fixed

- **api**: kept answers let go of their request, and public pages open while the api is away (0.2.940) ([#2252](https://github.com/fromcode119/framework/pull/2252))

## [0.2.939] - 2026-12-27

### Fixed

- **extensions**: installs leave no npm cache or half-made copies behind (0.2.939) ([#2251](https://github.com/fromcode119/framework/pull/2251))

## [0.2.938] - 2026-12-27

### Performance

- **storefront**: every public page is ready before its first visitor (0.2.938) ([#2250](https://github.com/fromcode119/framework/pull/2250))

## [0.2.937] - 2026-12-26

### Added

- **sites**: a site under a path of another site's address, one customers' console for a circle (0.2.937) ([#2248](https://github.com/fromcode119/framework/pull/2248))

### Fixed

- **sites**: a deployment that becomes several sites keeps finding its plugins' records ([#2249](https://github.com/fromcode119/framework/pull/2249))

## [0.2.936] - 2026-12-26

### Performance

- **storefront**: the pages people open are ready after a restart ([#2247](https://github.com/fromcode119/framework/pull/2247))

## [0.2.935] - 2026-12-26

### Performance

- **storefront**: a guest page carries only the styles it can use ([#2246](https://github.com/fromcode119/framework/pull/2246))

## [0.2.934] - 2026-12-26

### Fixed

- **storefront**: no visitor waits for a site's new program after an install (0.2.934) ([#2245](https://github.com/fromcode119/framework/pull/2245))

## [0.2.933] - 2026-12-26

### Fixed

- **core**: a web address keeps every letter of a name such as Tagdækning (0.2.933) ([#2243](https://github.com/fromcode119/framework/pull/2243))

## [0.2.932] - 2026-12-26

### Fixed

- **storefront**: kept pages stay ready, and a build yields to visitors ([#2244](https://github.com/fromcode119/framework/pull/2244))

## [0.2.931] - 2026-12-26

### Fixed

- **api**: the api takes much less memory (0.2.931) ([#2242](https://github.com/fromcode119/framework/pull/2242))

## [0.2.930] - 2026-12-26

### Fixed

- **pages**: an extension's page never empties a filled one, and six more languages (0.2.930) ([#2241](https://github.com/fromcode119/framework/pull/2241))

## [0.2.929] - 2026-12-26

### Fixed

- **database**: a MySQL search finds its columns, and text in JSON in any case (0.2.929) ([#2240](https://github.com/fromcode119/framework/pull/2240))

## [0.2.928] - 2026-12-26

### Fixed

- **console**: the console's own requests are compressed, statuses are stored as words and views wrap on a phone (0.2.928) ([#2239](https://github.com/fromcode119/framework/pull/2239))

## [0.2.927] - 2026-12-26

### Fixed

- **people**: erasing a person reads the audit trail in pages, not whole (0.2.927) ([#2238](https://github.com/fromcode119/framework/pull/2238))

## [0.2.926] - 2026-12-26

### Fixed

- **i18n**: a site's console and sign-in speak the site's language, and email confirmation starts at once (0.2.926) ([#2237](https://github.com/fromcode119/framework/pull/2237))

## [0.2.925] - 2026-12-26

### Fixed

- **sources**: a build that ends during a platform update is installed after it (0.2.925) ([#2235](https://github.com/fromcode119/framework/pull/2235))

## [0.2.924] - 2026-12-26

### Performance

- **storefront**: public pages are ready again right after their site changes (0.2.924) ([#2234](https://github.com/fromcode119/framework/pull/2234))

## [0.2.923] - 2026-12-26

### Added

- **updates**: the platform's update and plugin updates wait for each other (0.2.923) ([#2233](https://github.com/fromcode119/framework/pull/2233))

## [0.2.922] - 2026-12-26

### Fixed

- **release**: the image build's second try takes every base image from the other registry ([#2232](https://github.com/fromcode119/framework/pull/2232))

## [0.2.921] - 2026-12-26

### Fixed

- **storefront**: a chosen dark scheme starts the page's scripts at once (0.2.921) ([#2231](https://github.com/fromcode119/framework/pull/2231))

## [0.2.920] - 2026-12-25

### Performance

- **account**: the session is confirmed with the request (0.2.920) ([#2230](https://github.com/fromcode119/framework/pull/2230))

## [0.2.919] - 2026-12-25

### Performance

- **storefront**: a signed-in visitor's page begins before it is made (0.2.919) ([#2229](https://github.com/fromcode119/framework/pull/2229))

## [0.2.918] - 2026-12-25

### Performance

- **account**: ask for a person's records with the request, not after the site's settings (0.2.918) ([#2228](https://github.com/fromcode119/framework/pull/2228))

## [0.2.917] - 2026-12-25

### Performance

- one database connection per request, and no request for a head script a theme lacks ([#2227](https://github.com/fromcode119/framework/pull/2227))

## [0.2.916] - 2026-12-25

### Fixed

- **admin**: signing in holds when it changes the console's language (0.2.916) ([#2225](https://github.com/fromcode119/framework/pull/2225))

## [0.2.915] - 2026-12-25

### Performance

- **storefront**: a page's plan names the site's dictionary instead of carrying it ([#2226](https://github.com/fromcode119/framework/pull/2226))

## [0.2.914] - 2026-12-25

### Added

- **cli**: put a site's keys into its Integrations from the folder they are kept in ([#2223](https://github.com/fromcode119/framework/pull/2223))

### Fixed

- **console**: the signed-out screens use the kit's controls (0.2.914) ([#2224](https://github.com/fromcode119/framework/pull/2224))

## [0.2.913] - 2026-12-25

### Performance

- **storefront**: a signed-in visitor's next page does not wait for its program to start (0.2.913) ([#2222](https://github.com/fromcode119/framework/pull/2222))

## [0.2.912] - 2026-12-25

### Performance

- **auth**: requests that arrive together share one session lookup (0.2.912) ([#2221](https://github.com/fromcode119/framework/pull/2221))

## [0.2.911] - 2026-12-25

### Fixed

- **core**: a printed document reaches nothing outside (0.2.911) ([#2220](https://github.com/fromcode119/framework/pull/2220))

## [0.2.910] - 2026-12-25

### Performance

- **account**: an account page is half the size and asks less (0.2.910) ([#2219](https://github.com/fromcode119/framework/pull/2219))

## [0.2.909] - 2026-12-25

### Added

- **core**: extensions print PDF documents through the platform (0.2.909) ([#2218](https://github.com/fromcode119/framework/pull/2218))

## [0.2.908] - 2026-12-25

### Performance

- **account**: an account page is prepared in fewer steps (0.2.908) ([#2215](https://github.com/fromcode119/framework/pull/2215))

## [0.2.907] - 2026-12-24

### Fixed

- **console**: lists name what they create and alerts open their page (0.2.907) ([#2217](https://github.com/fromcode119/framework/pull/2217))

## [0.2.906] - 2026-12-24

### Fixed

- **console**: extension screens survive a refresh, search finds more, clearer new-record titles (0.2.906) ([#2216](https://github.com/fromcode119/framework/pull/2216))

## [0.2.904] - 2026-12-24

### Added

- **admin**: the assistant is one full-screen chat that finds, prepares and saves what is asked (0.2.904) ([#2203](https://github.com/fromcode119/framework/pull/2203))

## [0.2.903] - 2026-12-24

### Performance

- **account**: the customer account arrives with its content (0.2.903) ([#2214](https://github.com/fromcode119/framework/pull/2214))

## [0.2.902] - 2026-12-24

### Fixed

- **admin**: updates the platform starts by itself are seen in an open console (0.2.902) ([#2213](https://github.com/fromcode119/framework/pull/2213))

## [0.2.901] - 2026-12-24

### Fixed

- **admin**: a menu row carries its plugin's name, the last update is told in words (0.2.901) ([#2212](https://github.com/fromcode119/framework/pull/2212))

## [0.2.900] - 2026-12-24

### Added

- **sources**: one GitHub token for every source (0.2.900) ([#2210](https://github.com/fromcode119/framework/pull/2210))

## [0.2.899] - 2026-12-24

### Fixed

- **admin**: plain words for scheduled tasks and deploy memory, a wait for plugins still loading (0.2.899) ([#2209](https://github.com/fromcode119/framework/pull/2209))

## [0.2.898] - 2026-12-24

### Fixed

- **account**: sections open at their top and the account loads at once (0.2.898) ([#2208](https://github.com/fromcode119/framework/pull/2208))

## [0.2.897] - 2026-12-24

### Fixed

- **admin**: dates as titles, a closable update card, names instead of codes (0.2.897) ([#2207](https://github.com/fromcode119/framework/pull/2207))

## [0.2.896] - 2026-12-24

### Added

- **account**: clearer customer account, sections a site can leave out, shared choice and date fields (0.2.896) ([#2206](https://github.com/fromcode119/framework/pull/2206))

## [0.2.895] - 2026-12-24

### Fixed

- **admin**: words instead of codes, buttons that fit a phone, a page for too many requests (0.2.895) ([#2205](https://github.com/fromcode119/framework/pull/2205))

## [0.2.894] - 2026-12-24

### Added

- **auth**: sign in and password pages show the logo and pictures too (0.2.894) ([#2204](https://github.com/fromcode119/framework/pull/2204))

## [0.2.893] - 2026-12-24

### Fixed

- **auth**: the sign-up logo takes turns with the pictures on the whole panel (0.2.893) ([#2202](https://github.com/fromcode119/framework/pull/2202))

## [0.2.892] - 2026-12-24

### Fixed

- **admin**: the assistant page answers, restarts wait instead of failing, one language across the console (0.2.892) ([#2201](https://github.com/fromcode119/framework/pull/2201))

## [0.2.891] - 2026-12-24

### Added

- **auth**: a site can add a phone, a birth date, a logo and pictures to sign-up (0.2.891) ([#2200](https://github.com/fromcode119/framework/pull/2200))

## [0.2.890] - 2026-12-24

### Fixed

- **admin**: a button beside a field is as tall as the field on every screen (0.2.890) ([#2199](https://github.com/fromcode119/framework/pull/2199))

## [0.2.889] - 2026-12-24

### Fixed

- **admin**: updates stay visible on every page of the console (0.2.889) ([#2198](https://github.com/fromcode119/framework/pull/2198))

## [0.2.888] - 2026-12-24

### Added

- **tenants**: a site can sell sites, from sign-up to its owner's own server (0.2.888) ([#2158](https://github.com/fromcode119/framework/pull/2158))

## [0.2.887] - 2026-12-24

### Fixed

- **console**: the code editor comes from the console itself (0.2.887) ([#2197](https://github.com/fromcode119/framework/pull/2197))

## [0.2.886] - 2026-12-24

### Fixed

- **console**: the reader's language from the sign-in page on, and nothing cut (0.2.886) ([#2196](https://github.com/fromcode119/framework/pull/2196))

## [0.2.885] - 2026-12-24

### Fixed

- **console**: the operator's language everywhere, and no action that cannot work (0.2.885) ([#2195](https://github.com/fromcode119/framework/pull/2195))

## [0.2.884] - 2026-12-23

### Fixed

- **people**: a person and their account are linked, and two sentences that said the wrong thing (0.2.884) ([#2194](https://github.com/fromcode119/framework/pull/2194))

## [0.2.883] - 2026-12-23

### Fixed

- **console**: readable save refusals, conditional required fields, invitations and narrow screens (0.2.883) ([#2193](https://github.com/fromcode119/framework/pull/2193))

## [0.2.882] - 2026-12-23

### Fixed

- the plugins page opens at once (0.2.882) ([#2192](https://github.com/fromcode119/framework/pull/2192))

## [0.2.881] - 2026-12-23

### Fixed

- starter records in the site's language, the unhandled events screen (0.2.881) ([#2191](https://github.com/fromcode119/framework/pull/2191))

## [0.2.880] - 2026-12-23

### Fixed

- console wording and fit, sessions survive a database hiccup (0.2.880) ([#2190](https://github.com/fromcode119/framework/pull/2190))

## [0.2.879] - 2026-12-23

### Fixed

- **console**: forms opened over a record start filled, dates and names read right (0.2.879) ([#2189](https://github.com/fromcode119/framework/pull/2189))

## [0.2.878] - 2026-12-23

### Added

- **console**: the site at the head of the menu, the platform's pages under it (0.2.878) ([#2188](https://github.com/fromcode119/framework/pull/2188))

## [0.2.877] - 2026-12-23

### Fixed

- **console**: a field that points at another record keeps its short name and never creates one (0.2.877) ([#2187](https://github.com/fromcode119/framework/pull/2187))

## [0.2.876] - 2026-12-23

### Fixed

- **auth**: a sold workspace's two-step sign in carries its seller's name (0.2.876) ([#2186](https://github.com/fromcode119/framework/pull/2186))

## [0.2.875] - 2026-12-23

### Fixed

- **console**: plugin texts follow the console language and the save bar fits a phone (0.2.875) ([#2185](https://github.com/fromcode119/framework/pull/2185))

## [0.2.874] - 2026-12-23

### Added

- **console**: personal data is named in the console's language (0.2.874) ([#2182](https://github.com/fromcode119/framework/pull/2182))

## [0.2.873] - 2026-12-23

### Fixed

- **updater**: a rolling update never closes the public ports ([#2183](https://github.com/fromcode119/framework/pull/2183))

## [0.2.872] - 2026-12-23

### Fixed

- **core**: a plugin updated while its process is being replaced keeps its collections ([#2180](https://github.com/fromcode119/framework/pull/2180))

## [0.2.871] - 2026-12-23

### Fixed

- **console**: a refused new record keeps what was typed, extension screens open on the first visit, and texts load again after a failure (0.2.871) ([#2179](https://github.com/fromcode119/framework/pull/2179))

## [0.2.870] - 2026-12-23

### Fixed

- **api**: a request whose client left early no longer keeps its database connection ([#2177](https://github.com/fromcode119/framework/pull/2177))

## [0.2.869] - 2026-12-23

### Fixed

- **admin**: a list names the archive columns in the console's language (0.2.869) ([#2176](https://github.com/fromcode119/framework/pull/2176))

## [0.2.868] - 2026-12-22

### Added

- **records**: one way to open, edit and follow a record (0.2.868) ([#2175](https://github.com/fromcode119/framework/pull/2175))

## [0.2.867] - 2026-12-22

### Fixed

- **admin**: one card for what belongs to a record ([#2173](https://github.com/fromcode119/framework/pull/2173))

## [0.2.866] - 2026-12-22

### Added

- **admin**: a record lists what belongs to it ([#2170](https://github.com/fromcode119/framework/pull/2170))

### Fixed

- **account**: settings forms in rows, a typed birth date, and only this site's email streams ([#2171](https://github.com/fromcode119/framework/pull/2171))

## [0.2.865] - 2026-12-22

### Fixed

- **admin**: a record says "none yet" only about what something on the site keeps ([#2168](https://github.com/fromcode119/framework/pull/2168))

## [0.2.864] - 2026-12-22

### Fixed

- **api**: a select value that is not an option is refused, and a group edit is checked like a single one ([#2166](https://github.com/fromcode119/framework/pull/2166))

## [0.2.863] - 2026-12-22

### Fixed

- **core**: a number that is wrong is refused on collection writes, never replaced ([#2164](https://github.com/fromcode119/framework/pull/2164))
- **api**: update hooks are told which record is edited and how it is stored ([#2163](https://github.com/fromcode119/framework/pull/2163))

## [0.2.862] - 2026-12-22

### Fixed

- **storage**: delete removes a file that sits in the shared directory ([#2161](https://github.com/fromcode119/framework/pull/2161))

## [0.2.861] - 2026-12-22

### Fixed

- **tenants**: a deployment that becomes a platform keeps working for its first site and the next ([#2159](https://github.com/fromcode119/framework/pull/2159))

## [0.2.860] - 2026-12-21

### Added

- **tenants**: let a sign-up preset sell a site with a theme ([#2156](https://github.com/fromcode119/framework/pull/2156))

## [0.2.859] - 2026-12-21

### Fixed

- **tenants**: give the framework journals their site column before adoption ([#2152](https://github.com/fromcode119/framework/pull/2152))

## [0.2.858] - 2026-12-21

### Added

- **tenants**: add a second site to a single-site installation in one click ([#2150](https://github.com/fromcode119/framework/pull/2150))
- **release**: multi-arch images, GitHub Releases and a Docker-first create scaffolder ([#2148](https://github.com/fromcode119/framework/pull/2148))

### Fixed

- **release**: publish the create scaffolder to npm, not GitHub Packages ([#2149](https://github.com/fromcode119/framework/pull/2149))

## [0.2.857] - 2026-12-21

### Fixed

- **backups**: show what a nightly copy left out, and never remove it on restore ([#2146](https://github.com/fromcode119/framework/pull/2146))

## [0.2.856] - 2026-12-21

### Added

- **backups**: the platform makes the nightly server copies itself, or says plainly who does ([#2144](https://github.com/fromcode119/framework/pull/2144))

## [0.2.855] - 2026-12-21

### Fixed

- **updater**: move the edge with the release and retire one-shots that ran on an older image ([#2142](https://github.com/fromcode119/framework/pull/2142))

## [0.2.854] - 2026-12-21

### Fixed

- **updater**: keep only the serving version's images after a successful update ([#2140](https://github.com/fromcode119/framework/pull/2140))

## [0.2.853] - 2026-12-19

### Added

- **backup**: configurable number of kept archives and a disk check before the archive ([#2137](https://github.com/fromcode119/framework/pull/2137))

### Fixed

- **backup**: leave plugin .npm-cache folders out of the system archive ([#2138](https://github.com/fromcode119/framework/pull/2138))
- **backup**: a system archive without the database is a failed backup ([#2136](https://github.com/fromcode119/framework/pull/2136))

## [0.2.852] - 2026-12-19

### Fixed

- **admin**: an appearance's record editor can reach the fields a record holds back ([#2134](https://github.com/fromcode119/framework/pull/2134))

## [0.2.851] - 2026-12-19

### Fixed

- **api**: a sold workspace's team signs in on its seller with Google or Apple too ([#2132](https://github.com/fromcode119/framework/pull/2132))

## [0.2.850] - 2026-12-19

### Added

- **platform**: counters that follow a claimed key to whichever site holds it ([#2130](https://github.com/fromcode119/framework/pull/2130))

## [0.2.849] - 2026-12-19

### Added

- **i18n**: site copy in Spanish, Portuguese, German, French and Italian ([#2126](https://github.com/fromcode119/framework/pull/2126))

## [0.2.848] - 2026-12-19

### Fixed

- **platform**: a connection started on a customers' console comes back to it ([#2127](https://github.com/fromcode119/framework/pull/2127))

## [0.2.847] - 2026-12-19

### Fixed

- **api**: a sold workspace's team signs in on its seller without a membership there ([#2124](https://github.com/fromcode119/framework/pull/2124))

## [0.2.846] - 2026-12-19

### Fixed

- **api**: adding a person who already has an account gives them the role on it ([#2122](https://github.com/fromcode119/framework/pull/2122))

## [0.2.845] - 2026-12-18

### Added

- **integrations**: a sold workspace uses its seller's AI ([#2119](https://github.com/fromcode119/framework/pull/2119))

### Fixed

- **extension-builder**: a packed plugin keeps its seed ([#2121](https://github.com/fromcode119/framework/pull/2121))
- **arch-guard**: let a script for a sandboxed frame give that frame storage ([#2118](https://github.com/fromcode119/framework/pull/2118))

## [0.2.844] - 2026-12-18

### Fixed

- **auth**: a set-password email sent from a customers' console comes from the selling site ([#2117](https://github.com/fromcode119/framework/pull/2117))
- **api**: a list filtered by a relationship field matches the related id ([#2115](https://github.com/fromcode119/framework/pull/2115))

## [0.2.843] - 2026-12-18

### Fixed

- **tenants**: one sign-in for a site's customers' console ([#2113](https://github.com/fromcode119/framework/pull/2113))

## [0.2.842] - 2026-12-18

### Fixed

- **core**: publish scheduled content once per site ([#2111](https://github.com/fromcode119/framework/pull/2111))
- **tenants**: find a workspace with no address by id; end an erased site's sessions; faster console start ([#2110](https://github.com/fromcode119/framework/pull/2110))

## [0.2.841] - 2026-12-18

### Added

- **tenants**: sign-up workspaces opened only in the seller's customer console ([#2108](https://github.com/fromcode119/framework/pull/2108))

## [0.2.840] - 2026-12-18

### Added

- **document-plan**: a theme can have the files its blocks show read into the page ([#2106](https://github.com/fromcode119/framework/pull/2106))

## [0.2.839] - 2026-12-18

### Fixed

- **auth**: open the customer console straight from a link on the selling site ([#2104](https://github.com/fromcode119/framework/pull/2104))

## [0.2.838] - 2026-12-18

### Fixed

- **sdk**: the browser SDK exports RuntimeBootHintConstants ([#2102](https://github.com/fromcode119/framework/pull/2102))

## [0.2.837] - 2026-12-17

### Fixed

- **admin**: a list keeps its search and filters in the address ([#2100](https://github.com/fromcode119/framework/pull/2100))

## [0.2.836] - 2026-12-17

### Added

- **integrations**: add a colour field type for provider settings ([#2096](https://github.com/fromcode119/framework/pull/2096))

### Fixed

- **email**: stop a stream to an address whose mail keeps coming back ([#2098](https://github.com/fromcode119/framework/pull/2098))
- **plugins**: a file upload keeps its body when a plugin's middleware lets it through ([#2097](https://github.com/fromcode119/framework/pull/2097))

## [0.2.835] - 2026-12-16

### Fixed

- **admin**: open a draft from the list, and show a person's roles on this site ([#2094](https://github.com/fromcode119/framework/pull/2094))

## [0.2.834] - 2026-12-16

### Performance

- **plugins**: a plugin nobody uses keeps its memory on disk, not in RAM ([#2092](https://github.com/fromcode119/framework/pull/2092))

## [0.2.833] - 2026-12-16

### Fixed

- **admin**: word the email sending limit in every console language ([#2089](https://github.com/fromcode119/framework/pull/2089))

## [0.2.832] - 2026-12-16

### Performance

- **plugins**: a plugin's process starts from one file instead of some 680 ([#2088](https://github.com/fromcode119/framework/pull/2088))

## [0.2.831] - 2026-12-16

### Added

- **email**: a sending limit per mail provider, with room kept for essential mail and retries ([#2086](https://github.com/fromcode119/framework/pull/2086))

## [0.2.830] - 2026-12-16

### Performance

- **plugins**: a plugin's process returns the empty space a busy minute left behind ([#2084](https://github.com/fromcode119/framework/pull/2084))

## [0.2.829] - 2026-12-15

### Fixed

- **plugins**: a short burst of work no longer leaves a plugin's process large ([#2082](https://github.com/fromcode119/framework/pull/2082))

## [0.2.828] - 2026-12-15

### Performance

- **plugins**: a plugin's process gives back the memory it no longer uses ([#2080](https://github.com/fromcode119/framework/pull/2080))

## [0.2.827] - 2026-12-15

### Performance

- **storefront**: a site's program starts while its first page's data is fetched ([#2078](https://github.com/fromcode119/framework/pull/2078))

## [0.2.826] - 2026-12-15

### Performance

- **storefront**: a site answers its first visit after a pause sooner ([#2076](https://github.com/fromcode119/framework/pull/2076))

## [0.2.825] - 2026-12-15

### Added

- **geo**: name the network an address belongs to ([#2074](https://github.com/fromcode119/framework/pull/2074))

## [0.2.824] - 2026-12-15

### Performance

- **storefront**: hiding contact details no longer slows a large page down ([#2072](https://github.com/fromcode119/framework/pull/2072))

## [0.2.823] - 2026-12-15

### Performance

- **storefront**: less memory for a large site, and no program files left behind ([#2070](https://github.com/fromcode119/framework/pull/2070))

## [0.2.822] - 2026-12-15

### Added

- **email**: offer each outgoing message to the email.tracking provider ([#1972](https://github.com/fromcode119/framework/pull/1972))

### Fixed

- **tenants**: a customers' console keeps the look the site sells ([#2068](https://github.com/fromcode119/framework/pull/2068))

## [0.2.821] - 2026-12-15

### Performance

- **storefront**: a site's render process holds less at rest, and keeps what it caches per language ([#2066](https://github.com/fromcode119/framework/pull/2066))

## [0.2.820] - 2026-12-14

### Fixed

- **storefront**: native pages that read process.env render from the render parent ([#2064](https://github.com/fromcode119/framework/pull/2064))

## [0.2.819] - 2026-12-14

### Fixed

- **auth**: a password reset confirms the email; show/hide password ([#2062](https://github.com/fromcode119/framework/pull/2062))

### Performance

- **storefront**: warm the render parent on a whole page document ([#2061](https://github.com/fromcode119/framework/pull/2061))

## [0.2.818] - 2026-12-14

### Performance

- **storefront**: the render parent runs a world's boot before it makes any guest ([#2059](https://github.com/fromcode119/framework/pull/2059))

## [0.2.817] - 2026-12-14

### Fixed

- **api**: keep the console navigation out of storefront pages ([#2057](https://github.com/fromcode119/framework/pull/2057))

## [0.2.816] - 2026-12-14

### Fixed

- **core**: a platform route an update adds is not hidden by the plugin's catch-all ([#2055](https://github.com/fromcode119/framework/pull/2055))

## [0.2.815] - 2026-12-14

### Fixed

- **admin**: saving plugin settings keeps the secrets left blank ([#2053](https://github.com/fromcode119/framework/pull/2053))
- **storefront**: measure a program guest whenever it rests, against the least its generation held at rest ([#2051](https://github.com/fromcode119/framework/pull/2051))

## [0.2.814] - 2026-12-14

### Fixed

- **admin**: a locked related record is drawn as a locked field ([#2050](https://github.com/fromcode119/framework/pull/2050))

## [0.2.813] - 2026-12-14

### Fixed

- **admin**: an update that needs approval opens the approval dialog ([#2047](https://github.com/fromcode119/framework/pull/2047))

### Performance

- **storefront**: renew a program guest that rests holding much more than at its first rest ([#2048](https://github.com/fromcode119/framework/pull/2048))

## [0.2.812] - 2026-12-14

### Fixed

- **core**: a peer's provider survives its parent's restart and a re-enable ([#2045](https://github.com/fromcode119/framework/pull/2045))

## [0.2.811] - 2026-12-14

### Performance

- **storefront**: a program guest keeps at most 256 KiB of a site's shared parts ([#2043](https://github.com/fromcode119/framework/pull/2043))

## [0.2.810] - 2026-12-14

### Fixed

- **storefront**: build the renderer that adds a site's program to the render parent's ([#2041](https://github.com/fromcode119/framework/pull/2041))

## [0.2.809] - 2026-12-14

### Added

- **storefront**: make program guests from one render parent ([#2039](https://github.com/fromcode119/framework/pull/2039))

## [0.2.808] - 2026-12-14

### Fixed

- **tenants**: a plan bought on the selling site reaches the workspace a console account holds ([#2037](https://github.com/fromcode119/framework/pull/2037))
- **core**: toCamelCaseKeysDeep keeps dates and other non-plain values ([#2036](https://github.com/fromcode119/framework/pull/2036))

## [0.2.807] - 2026-12-13

### Fixed

- **account**: ask for the site's sign-in again instead of a console sign-in nobody can pass ([#2034](https://github.com/fromcode119/framework/pull/2034))

## [0.2.806] - 2026-12-13

### Fixed

- **auth**: a sold workspace opens for its owner whichever account they signed in with ([#2032](https://github.com/fromcode119/framework/pull/2032))

## [0.2.805] - 2026-12-13

### Fixed

- **auth**: signing in to a customers' console always lands inside it ([#2030](https://github.com/fromcode119/framework/pull/2030))

## [0.2.804] - 2026-12-13

### Added

- **admin**: the person's account inside a site's customers' console ([#2028](https://github.com/fromcode119/framework/pull/2028))

## [0.2.803] - 2026-12-13

### Fixed

- **auth**: a site with a customers' console has no account pages of its own ([#2026](https://github.com/fromcode119/framework/pull/2026))

## [0.2.802] - 2026-12-13

### Fixed

- **auth**: sign up with a provider where sign-up also makes a workspace ([#2024](https://github.com/fromcode119/framework/pull/2024))

## [0.2.801] - 2026-12-13

_No user-facing changes._

## [0.2.800] - 2026-12-13

### Fixed

- **dev**: mount document-plan into the api container ([#2019](https://github.com/fromcode119/framework/pull/2019))

### Performance

- **storefront**: stop a site's program guest once no page needs it ([#2021](https://github.com/fromcode119/framework/pull/2021))

## [0.2.799] - 2026-12-12

### Added

- **email**: a site sending through the platform's mail server can name its own From ([#2018](https://github.com/fromcode119/framework/pull/2018))

## [0.2.798] - 2026-12-12

### Added

- **admin**: appearances can draw the forgot and reset password screens ([#2014](https://github.com/fromcode119/framework/pull/2014))

### Fixed

- **storefront**: set side-by-side labels apart and leave forms out of AI text ([#2015](https://github.com/fromcode119/framework/pull/2015))

## [0.2.797] - 2026-12-12

### Fixed

- **auth**: security emails name the device instead of the raw User-Agent ([#2012](https://github.com/fromcode119/framework/pull/2012))
- **tenants**: links a sold workspace sends work, on its seller's domain ([#2011](https://github.com/fromcode119/framework/pull/2011))

## [0.2.796] - 2026-12-12

### Added

- **core**: a capability provider may declare its label for exactly one ([#2009](https://github.com/fromcode119/framework/pull/2009))

## [0.2.795] - 2026-12-12

### Added

- **storefront**: lead an AI agent's text with the page's own facts ([#2007](https://github.com/fromcode119/framework/pull/2007))

## [0.2.794] - 2026-12-12

### Added

- **storefront**: send AI crawlers the page as text ([#2005](https://github.com/fromcode119/framework/pull/2005))

## [0.2.793] - 2026-12-12

### Added

- **storefront**: answer a page as Markdown to a client that asks for it ([#2003](https://github.com/fromcode119/framework/pull/2003))

## [0.2.792] - 2026-12-11

### Added

- **storefront**: the document says before first paint whether a session exists ([#2001](https://github.com/fromcode119/framework/pull/2001))

### Fixed

- **auth**: an ended session removes the domain-wide signed-in marker ([#2000](https://github.com/fromcode119/framework/pull/2000))

## [0.2.791] - 2026-12-11

### Added

- **integrations**: fill sign-in credentials from the provider's own file ([#1998](https://github.com/fromcode119/framework/pull/1998))

## [0.2.790] - 2026-12-11

### Added

- **auth**: social sign-in buttons for extensions, and an api-host return address ([#1995](https://github.com/fromcode119/framework/pull/1995))

## [0.2.789] - 2026-12-11

### Fixed

- **admin**: start the record's side column level with the main one ([#1994](https://github.com/fromcode119/framework/pull/1994))
- **admin**: a list setting's multi-line field is a text area, and Add stays inside the card ([#1993](https://github.com/fromcode119/framework/pull/1993))

## [0.2.788] - 2026-12-10

### Fixed

- **tenants**: the person who signs up becomes the owner of their new workspace ([#1991](https://github.com/fromcode119/framework/pull/1991))

## [0.2.787] - 2026-12-10

### Fixed

- **frontend**: put plugin default sheets ahead of the theme stylesheet ([#1989](https://github.com/fromcode119/framework/pull/1989))
- **core**: a plugin update no longer kills the new process with the old one ([#1987](https://github.com/fromcode119/framework/pull/1987))

## [0.2.786] - 2026-12-10

### Fixed

- **storefront**: stop the render host of a generation no site is drawn by ([#1985](https://github.com/fromcode119/framework/pull/1985))
- **core**: updating an extension no longer kills its new process ([#1986](https://github.com/fromcode119/framework/pull/1986))

## [0.2.785] - 2026-12-10

### Fixed

- **storefront**: the front stops holding memory it is not using ([#1983](https://github.com/fromcode119/framework/pull/1983))

## [0.2.784] - 2026-12-10

### Added

- **storefront**: the front mode container runs no Node server ([#1980](https://github.com/fromcode119/framework/pull/1980))

### Performance

- **storefront**: the front keeps its api connections and stops copying the plan for every page ([#1981](https://github.com/fromcode119/framework/pull/1981))

## [0.2.783] - 2026-12-10

### Added

- **tenants**: a workspace plan grant carries the selling site's own details ([#1978](https://github.com/fromcode119/framework/pull/1978))
- **storefront**: the native front starts a Node render host only when a page needs one ([#1977](https://github.com/fromcode119/framework/pull/1977))
- **storefront**: the native front answers the internal restart and status endpoints itself ([#1976](https://github.com/fromcode119/framework/pull/1976))

## [0.2.782] - 2026-12-10

### Added

- **storefront**: the native front answers every other page request as the storefront does ([#1974](https://github.com/fromcode119/framework/pull/1974))
- **storefront**: the api answers the site's root files and the front passes /api to the api ([#1973](https://github.com/fromcode119/framework/pull/1973))

## [0.2.781] - 2026-12-10

### Added

- **storefront**: the native front translates, measures and warms its programs itself ([#1970](https://github.com/fromcode119/framework/pull/1970))

## [0.2.780] - 2026-12-10

### Added

- **storefront**: the pages an emailed link opens are drawn by every storefront host ([#1968](https://github.com/fromcode119/framework/pull/1968))

## [0.2.779] - 2026-12-10

### Added

- **storefront**: the api answers every page address the native front is asked for ([#1964](https://github.com/fromcode119/framework/pull/1964))

### Fixed

- **frontend**: the document route configures the server api host again ([#1965](https://github.com/fromcode119/framework/pull/1965))

### Performance

- **storefront**: a page the native front draws costs what it costs under Next ([#1966](https://github.com/fromcode119/framework/pull/1966))

## [0.2.778] - 2026-12-10

### Added

- **storefront**: the native front asks the api for a page's plan first ([#1962](https://github.com/fromcode119/framework/pull/1962))
- **api**: answer a storefront page's plan from the api, in process ([#1961](https://github.com/fromcode119/framework/pull/1961))

## [0.2.777] - 2026-12-10

### Added

- **frontend**: the native front lays the build's document assets over every plan ([#1959](https://github.com/fromcode119/framework/pull/1959))
- **frontend**: the native front decides itself whether a program can be served ([#1958](https://github.com/fromcode119/framework/pull/1958))

## [0.2.776] - 2026-12-10

### Fixed

- **frontend**: server render formats with the same plugin APIs as the browser ([#1956](https://github.com/fromcode119/framework/pull/1956))

## [0.2.775] - 2026-12-10

### Fixed

- **frontend**: send the site's security headers with natively drawn pages ([#1954](https://github.com/fromcode119/framework/pull/1954))

## [0.2.774] - 2026-12-10

### Fixed

- **frontend**: the native prelude resolves the document-plan package to source ([#1952](https://github.com/fromcode119/framework/pull/1952))

## [0.2.773] - 2026-12-10

### Added

- **document-plan**: an in-process api transport ([#1949](https://github.com/fromcode119/framework/pull/1949))

## [0.2.772] - 2026-12-09

### Added

- **frontend**: native storefront front, stage A of the no-Node storefront (FRONTEND_SERVER=front) ([#1923](https://github.com/fromcode119/framework/pull/1923))
- **cli**: --frontend-server front builds the native front and the prelude it mounts ([#1939](https://github.com/fromcode119/framework/pull/1939))

### Fixed

- **api**: a redirect rule that says a path is gone reaches the storefront, so it answers 410 ([#1942](https://github.com/fromcode119/framework/pull/1942))

## [0.2.771] - 2026-12-09

### Added

- **cli**: a built-storefront stack mounts each mounted package's manifest and takes --frontend-server ([#1938](https://github.com/fromcode119/framework/pull/1938))

### Fixed

- **frontend**: a new storefront warms its native sites, largest first, once the api is up ([#1940](https://github.com/fromcode119/framework/pull/1940))

## [0.2.770] - 2026-12-09

### Fixed

- **core**: a native guest reads its program from its own directory; shared dirs back to 1770 ([#1936](https://github.com/fromcode119/framework/pull/1936))

## [0.2.769] - 2026-12-09

### Fixed

- **frontend**: retire a native site's fallback Node world after ten idle minutes ([#1933](https://github.com/fromcode119/framework/pull/1933))
- **core**: the privileged spawner checks what an order names ([#1930](https://github.com/fromcode119/framework/pull/1930))
- **cli**: stack up --built-storefront runs the storefront as production does ([#1932](https://github.com/fromcode119/framework/pull/1932))

## [0.2.768] - 2026-12-09

### Fixed

- **core**: shared temp dirs stay passable for guests (1771) — release 0.2.768 ([#1931](https://github.com/fromcode119/framework/pull/1931))

## [0.2.767] - 2026-12-09

### Fixed

- **core**: guest spawner follows no link, counts directories, meters CPU of exited workers ([#1924](https://github.com/fromcode119/framework/pull/1924))

### Performance

- **frontend**: translate a native site's program before its Node world starts ([#1928](https://github.com/fromcode119/framework/pull/1928))

## [0.2.766] - 2026-12-09

_No user-facing changes._

## [0.2.765] - 2026-12-09

### Added

- **admin**: a field that keeps its own record saves with the edit sheet ([#1921](https://github.com/fromcode119/framework/pull/1921))
- **frontend**: a site with no ssr_renderer value is drawn by the native renderer ([#1917](https://github.com/fromcode119/framework/pull/1917))

### Fixed

- **core**: a stored ssr_renderer of node becomes native, once ([#1919](https://github.com/fromcode119/framework/pull/1919))

## [0.2.764] - 2026-12-09

### Fixed

- **frontend**: retire a native site's Node render host when its program is ready ([#1915](https://github.com/fromcode119/framework/pull/1915))
- **frontend**: do not retry a translation that ran out of memory until more is offered ([#1914](https://github.com/fromcode119/framework/pull/1914))

### Performance

- **frontend**: start the launcher directly, not under npm run start ([#1913](https://github.com/fromcode119/framework/pull/1913))
- **frontend**: merge a server render's translations once per change ([#1911](https://github.com/fromcode119/framework/pull/1911))

## [0.2.763] - 2026-12-09

### Performance

- **frontend**: translate site programs with the native renderer binary ([#1910](https://github.com/fromcode119/framework/pull/1910))

## [0.2.762] - 2026-12-09

_No user-facing changes._

## [0.2.761] - 2026-12-09

### Fixed

- **frontend**: server-render the themed page on the unsubscribe and file-share routes ([#1906](https://github.com/fromcode119/framework/pull/1906))

## [0.2.760] - 2026-12-08

### Performance

- **frontend**: load a plugin's server bundle only when a page needs it ([#1904](https://github.com/fromcode119/framework/pull/1904))

## [0.2.759] - 2026-12-08

_No user-facing changes._

## [0.2.758] - 2026-12-08

### Added

- **frontend**: the native renderer's Intl data ships beside it ([#1900](https://github.com/fromcode119/framework/pull/1900))

## [0.2.757] - 2026-12-08

### Added

- OAuth 2.1 authorization server for outside apps ([#1894](https://github.com/fromcode119/framework/pull/1894))

## [0.2.756] - 2026-12-08

### Performance

- **frontend**: native programs and the prelude carry the index each process maps ([#1897](https://github.com/fromcode119/framework/pull/1897))

## [0.2.755] - 2026-12-08

_No user-facing changes._

## [0.2.754] - 2026-12-08

### Fixed

- **frontend**: a site's previous native program stops when it moves to a new generation ([#1892](https://github.com/fromcode119/framework/pull/1892))

## [0.2.753] - 2026-12-08

### Fixed

- **react**: account and sign-in pages start the runtime at once ([#1889](https://github.com/fromcode119/framework/pull/1889))

## [0.2.752] - 2026-12-08

_No user-facing changes._

## [0.2.751] - 2026-12-08

_No user-facing changes._

## [0.2.750] - 2026-12-08

### Performance

- **frontend,api**: fewer serial api round trips per storefront render; per-site memo eviction ([#1884](https://github.com/fromcode119/framework/pull/1884))

## [0.2.749] - 2026-12-08

_No user-facing changes._

## [0.2.748] - 2026-12-08

### Added

- **frontend**: native rendering refuses a program it cannot wholly run, and the console says why ([#1880](https://github.com/fromcode119/framework/pull/1880))

### Fixed

- **security**: admin and frontend read the generated internal service secret ([#1879](https://github.com/fromcode119/framework/pull/1879))

## [0.2.747] - 2026-12-08

### Fixed

- **gateway**: keep /plugins/<slug> reachable on an api host bound to one extension ([#1877](https://github.com/fromcode119/framework/pull/1877))
- **account**: loading placeholders take the account palette ([#1876](https://github.com/fromcode119/framework/pull/1876))

## [0.2.746] - 2026-12-08

### Performance

- **frontend**: the native renderer keeps translations and configuration between renders ([#1874](https://github.com/fromcode119/framework/pull/1874))

## [0.2.745] - 2026-12-08

_No user-facing changes._

## [0.2.744] - 2026-12-07

### Fixed

- **frontend**: native renderer knows language tags as Intl does ([#1870](https://github.com/fromcode119/framework/pull/1870))

## [0.2.743] - 2026-12-07

### Fixed

- **frontend**: native renderer reads lazily loaded dictionaries through their Proxy traps ([#1868](https://github.com/fromcode119/framework/pull/1868))

## [0.2.742] - 2026-12-07

### Fixed

- **frontend**: native renderer runs static blocks at load; faster operators ([#1866](https://github.com/fromcode119/framework/pull/1866))
- **admin**: name the extension at a host's root on an existing site ([#1865](https://github.com/fromcode119/framework/pull/1865))

## [0.2.741] - 2026-12-07

### Added

- **tenants**: an api host can answer one extension at its root ([#1858](https://github.com/fromcode119/framework/pull/1858))

### Performance

- **frontend**: native renderer renders style-library pages in half the time ([#1863](https://github.com/fromcode119/framework/pull/1863))

## [0.2.740] - 2026-12-07

### Fixed

- **frontend**: native renderer builds its prelude again ([#1861](https://github.com/fromcode119/framework/pull/1861))

## [0.2.739] - 2026-12-07

### Fixed

- **frontend**: native renderer runs self-registering classes and reads long strings in linear time ([#1859](https://github.com/fromcode119/framework/pull/1859))

## [0.2.738] - 2026-12-07

### Fixed

- **frontend**: native renderer frees a component library's per-render theme ([#1856](https://github.com/fromcode119/framework/pull/1856))

## [0.2.737] - 2026-12-07

### Fixed

- **frontend**: native renderer writes booking calendar dates; a fresh program is warmed before serving ([#1854](https://github.com/fromcode119/framework/pull/1854))

## [0.2.736] - 2026-12-07

### Fixed

- **frontend**: native renderer writes dates for a locale and keeps error types ([#1852](https://github.com/fromcode119/framework/pull/1852))

## [0.2.735] - 2026-12-07

### Added

- **sites**: change a site's id from the admin ([#1849](https://github.com/fromcode119/framework/pull/1849))

## [0.2.734] - 2026-12-07

### Fixed

- **admin**: settings menu in the console's language, one 'Платформа', settings pages searchable ([#1844](https://github.com/fromcode119/framework/pull/1844))

## [0.2.733] - 2026-12-07

### Fixed

- **frontend**: native renderer passes props through compiled object rest and formats numbers for a locale ([#1846](https://github.com/fromcode119/framework/pull/1846))
- **auth**: sign-in provider buttons in the first paint ([#1845](https://github.com/fromcode119/framework/pull/1845))

## [0.2.732] - 2026-12-07

### Fixed

- **frontend**: native renderer translates large builds within memory again ([#1842](https://github.com/fromcode119/framework/pull/1842))

## [0.2.731] - 2026-12-07

### Fixed

- **sources**: a source renames itself to the slug its repository now builds ([#1838](https://github.com/fromcode119/framework/pull/1838))

## [0.2.730] - 2026-12-07

### Fixed

- **plugins**: clear update-all notice; Updates reachable on single-site installs; core install shows progress ([#1837](https://github.com/fromcode119/framework/pull/1837))

## [0.2.729] - 2026-12-07

_No user-facing changes._

## [0.2.728] - 2026-12-07

_No user-facing changes._

## [0.2.727] - 2026-12-07

### Added

- **auth**: Sign in with Apple on the website ([#1829](https://github.com/fromcode119/framework/pull/1829))

### Fixed

- **frontend**: retire a site's Node world once the native renderer serves it ([#1830](https://github.com/fromcode119/framework/pull/1830))

## [0.2.726] - 2026-12-07

### Fixed

- **admin**: plain loading words, a code for a wrong current password, appearance colour scheme ([#1827](https://github.com/fromcode119/framework/pull/1827))

## [0.2.725] - 2026-12-07

### Added

- **frontend**: per-site native renderer with Node fallback ([#1825](https://github.com/fromcode119/framework/pull/1825))

## [0.2.724] - 2026-12-07

### Fixed

- new sites keep their host roles; a site sees only its own plugins' capabilities ([#1823](https://github.com/fromcode119/framework/pull/1823))
- **extension-builder**: name the plugin and the reason when its server bundle is not built ([#1822](https://github.com/fromcode119/framework/pull/1822))

## [0.2.723] - 2026-12-06

_No user-facing changes._

## [0.2.722] - 2026-12-06

### Added

- **appearance**: @appearance/ alias; one base class for admin pages with route parameters ([#1818](https://github.com/fromcode119/framework/pull/1818))
- **arch-guard**: forbid the type modifier on imports and re-exports ([#1814](https://github.com/fromcode119/framework/pull/1814))

### Fixed

- **media**: add the folder table's site column on a deployment with no sites ([#1816](https://github.com/fromcode119/framework/pull/1816))
- **admin**: export the nav item and shell user an appearance shell is given ([#1817](https://github.com/fromcode119/framework/pull/1817))
- **cli**: read edge socket ports when Nagle is switched off, not after close ([#1815](https://github.com/fromcode119/framework/pull/1815))

## [0.2.721] - 2026-12-06

### Fixed

- **tenants**: a workspace sold through a customers' console answers on no host of its own ([#1811](https://github.com/fromcode119/framework/pull/1811))

## [0.2.720] - 2026-12-06

### Fixed

- **tenants**: a workspace sold through a customers' console has no address of its own ([#1809](https://github.com/fromcode119/framework/pull/1809))

## [0.2.719] - 2026-12-06

### Fixed

- **auth**: customers' console entry and its name ([#1807](https://github.com/fromcode119/framework/pull/1807))

## [0.2.718] - 2026-12-06

### Performance

- **frontend**: send a page's dictionary to the template renderer once, not with every page ([#1805](https://github.com/fromcode119/framework/pull/1805))

## [0.2.717] - 2026-12-06

### Added

- **tenancy**: one console address for the workspaces a site sells ([#1803](https://github.com/fromcode119/framework/pull/1803))

## [0.2.716] - 2026-12-06

### Fixed

- **frontend**: a template renderer that cannot be reached never holds up a page ([#1801](https://github.com/fromcode119/framework/pull/1801))

## [0.2.715] - 2026-12-06

### Fixed

- **deploy**: the edge container gets tcp_migrate_req=1 itself ([#1799](https://github.com/fromcode119/framework/pull/1799))

## [0.2.714] - 2026-12-06

### Added

- **frontend**: render themes that ship templates through a native renderer ([#1797](https://github.com/fromcode119/framework/pull/1797))

## [0.2.713] - 2026-12-05

### Added

- **frontend**: let a theme prefetch entry name the pages it serves ([#1795](https://github.com/fromcode119/framework/pull/1795))

## [0.2.712] - 2026-12-05

### Added

- **frontend**: a theme block that draws another block inside it counts that block as on the page ([#1793](https://github.com/fromcode119/framework/pull/1793))

## [0.2.711] - 2026-12-05

### Fixed

- **edge**: forward without Nagle's algorithm ([#1791](https://github.com/fromcode119/framework/pull/1791))
- **frontend**: a prefetch answered with a 4xx is not retried ([#1790](https://github.com/fromcode119/framework/pull/1790))
- **extension-builder**: strip a worktree's .git file from a packed extension ([#1789](https://github.com/fromcode119/framework/pull/1789))

## [0.2.710] - 2026-12-05

### Fixed

- **admin**: a multi-choice field with nothing chosen is empty on the record card ([#1787](https://github.com/fromcode119/framework/pull/1787))

## [0.2.709] - 2026-12-05

### Added

- **admin**: ScanDialog reads codes from a photo and collects several at once ([#1785](https://github.com/fromcode119/framework/pull/1785))

## [0.2.708] - 2026-12-05

### Fixed

- **admin**: a select holding several choices reads as its option labels ([#1783](https://github.com/fromcode119/framework/pull/1783))

## [0.2.707] - 2026-12-05

### Added

- **admin**: collection list views; label printer rolls in LabelSheet ([#1781](https://github.com/fromcode119/framework/pull/1781))

## [0.2.706] - 2026-12-04

### Fixed

- **extension-builder**: the build server stages every local import of the plugin UI vite config ([#1779](https://github.com/fromcode119/framework/pull/1779))

## [0.2.705] - 2026-12-04

### Fixed

- **admin**: an upload field of a media file reads as the file ([#1776](https://github.com/fromcode119/framework/pull/1776))

### Performance

- **sdk,frontend**: a server bundle opens only the dictionary of the language being rendered ([#1777](https://github.com/fromcode119/framework/pull/1777))

## [0.2.704] - 2026-12-04

_No user-facing changes._

## [0.2.703] - 2026-12-04

### Fixed

- **core**: a guest process loads the production build of React ([#1774](https://github.com/fromcode119/framework/pull/1774))
- **frontend**: a render host loads only the exports a bundle imports from a barrel package ([#1773](https://github.com/fromcode119/framework/pull/1773))
- **admin**: do not list the per-language variables of a localized setting a second time ([#1771](https://github.com/fromcode119/framework/pull/1771))

## [0.2.702] - 2026-12-04

### Added

- **themes**: localizedText theme setting type ([#1767](https://github.com/fromcode119/framework/pull/1767))

### Fixed

- **frontend**: keep the main process's page and payload caches inside the container budget ([#1769](https://github.com/fromcode119/framework/pull/1769))
- **admin**: store each language of a localizedText theme setting in its own variable ([#1768](https://github.com/fromcode119/framework/pull/1768))

## [0.2.701] - 2026-12-03

### Added

- **localization**: default-language-only path prefixes ([#1765](https://github.com/fromcode119/framework/pull/1765))

## [0.2.700] - 2026-12-03

### Performance

- **frontend**: render hosts run without JIT and return their garbage ([#1763](https://github.com/fromcode119/framework/pull/1763))

## [0.2.699] - 2026-12-03

### Added

- **updater**: apply a service's sysctls to its container ([#1761](https://github.com/fromcode119/framework/pull/1761))

### Fixed

- **plugins**: a site no longer browses the platform's plugins to switch on ([#1760](https://github.com/fromcode119/framework/pull/1760))

## [0.2.698] - 2026-12-03

### Fixed

- **react**: closing the save dialog cancels a download instead of showing an error ([#1758](https://github.com/fromcode119/framework/pull/1758))

## [0.2.697] - 2026-12-03

### Fixed

- **auth**: an account with any customer role gets its owed workspace; only operators are left out ([#1756](https://github.com/fromcode119/framework/pull/1756))

## [0.2.696] - 2026-12-03

### Fixed

- **auth**: an existing customer account gets the workspace its site sells when it opens the console ([#1754](https://github.com/fromcode119/framework/pull/1754))

## [0.2.695] - 2026-12-03

### Fixed

- **deploy**: a deploy moves the box's own updater to the version too ([#1752](https://github.com/fromcode119/framework/pull/1752))
- **updater**: a compose key may be used only once every deployed updater applies it ([#1751](https://github.com/fromcode119/framework/pull/1751))

## [0.2.694] - 2026-12-03

### Fixed

- **core**: a capability an isolated plugin provides survives an api taking its process over ([#1747](https://github.com/fromcode119/framework/pull/1747))

## [0.2.693] - 2026-12-03

### Fixed

- **account**: the account front page of a site that sold a workspace is that workspace's console ([#1748](https://github.com/fromcode119/framework/pull/1748))

## [0.2.692] - 2026-12-03

### Fixed

- **api**: a site's favicon, apple-touch-icon and theme files are not marked noindex ([#1744](https://github.com/fromcode119/framework/pull/1744))

## [0.2.691] - 2026-12-02

### Fixed

- **gateway**: fetch the routing map on a timer; edge says why it cannot reach the platform ([#1742](https://github.com/fromcode119/framework/pull/1742))

## [0.2.690] - 2026-12-02

### Added

- **sites**: circles of sites with shared accounts and sign-in ([#1727](https://github.com/fromcode119/framework/pull/1727))

### Fixed

- **deploy**: frontend swap headroom for many resident theme render hosts ([#1740](https://github.com/fromcode119/framework/pull/1740))

## [0.2.689] - 2026-12-02

### Added

- **backups**: set how many server backup copies are kept, from Settings → Backups ([#1737](https://github.com/fromcode119/framework/pull/1737))

### Fixed

- **frontend**: bound the per-host verdict and response-header caches ([#1718](https://github.com/fromcode119/framework/pull/1718))
- **frontend**: render hosts — one boot per site at a time, lean V8 flags ([#1735](https://github.com/fromcode119/framework/pull/1735))

## [0.2.688] - 2026-12-02

### Fixed

- **auth**: a sign-in that asks for the account page still opens the workspace console ([#1734](https://github.com/fromcode119/framework/pull/1734))

## [0.2.687] - 2026-12-02

### Fixed

- **frontend**: drop what a site kept at an older content revision ([#1732](https://github.com/fromcode119/framework/pull/1732))

## [0.2.686] - 2026-12-01

### Added

- **email**: read the bounce mailbox as the SMTP account ([#1730](https://github.com/fromcode119/framework/pull/1730))

## [0.2.685] - 2026-12-01

### Added

- **auth**: one sign-in on the selling site opens the workspace console ([#1728](https://github.com/fromcode119/framework/pull/1728))

## [0.2.684] - 2026-12-01

### Fixed

- **plugins**: a link open on a private site answers HEAD as well as GET ([#1725](https://github.com/fromcode119/framework/pull/1725))

## [0.2.683] - 2026-12-01

### Added

- **gateway**: short root addresses an extension claims ([#1723](https://github.com/fromcode119/framework/pull/1723))

### Fixed

- **admin**: send untouched read-only fields back as stored ([#1719](https://github.com/fromcode119/framework/pull/1719))

### Changed

- Confirm an account's email by hand ([#1722](https://github.com/fromcode119/framework/pull/1722))

## [0.2.682] - 2026-12-01

### Fixed

- **core**: a platform connection returning to a workspace console is console traffic ([#1720](https://github.com/fromcode119/framework/pull/1720))

## [0.2.681] - 2026-12-01

### Fixed

- **localization**: keep spaces while typing in per-language inputs ([#1716](https://github.com/fromcode119/framework/pull/1716))

## [0.2.680] - 2026-12-01

### Added

- **plugins**: a plugin route can answer on a site not open to visitors ([#1713](https://github.com/fromcode119/framework/pull/1713))

### Fixed

- **sites**: redirect a host to the primary one; no public address for pageless records ([#1714](https://github.com/fromcode119/framework/pull/1714))

## [0.2.679] - 2026-12-01

### Fixed

- **sites**: a new workspace gets its plugins' seed data ([#1711](https://github.com/fromcode119/framework/pull/1711))

## [0.2.678] - 2026-11-30

### Added

- **admin**: an appearance can draw a collection's list, and read and set a record's values ([#1709](https://github.com/fromcode119/framework/pull/1709))

## [0.2.677] - 2026-11-30

### Fixed

- **auth**: keep API keys and the second factor within the account's real reach ([#1704](https://github.com/fromcode119/framework/pull/1704))

## [0.2.676] - 2026-11-30

### Fixed

- **frontend**: an icon imported under its former name hydrates like the server drew it ([#1702](https://github.com/fromcode119/framework/pull/1702))
- **email**: reuse one pooled SMTP connection across messages ([#1705](https://github.com/fromcode119/framework/pull/1705))

## [0.2.675] - 2026-11-30

### Added

- **tenants**: a selling site can ask its workspaces to carry a credit line ([#1703](https://github.com/fromcode119/framework/pull/1703))
- **tenants**: sign-up on a site can create the person their own workspace ([#1700](https://github.com/fromcode119/framework/pull/1700))

## [0.2.674] - 2026-11-30

### Fixed

- **plugins**: a plugin cannot call another's personal-data handlers ([#1699](https://github.com/fromcode119/framework/pull/1699))
- **personal-data**: close the gaps left by account deletion ([#1698](https://github.com/fromcode119/framework/pull/1698))

## [0.2.673] - 2026-11-30

### Fixed

- **personal-data**: erase deleted accounts again after a backup restore ([#1696](https://github.com/fromcode119/framework/pull/1696))

## [0.2.672] - 2026-11-30

### Fixed

- **edge**: send everything the server answered before closing the visitor's connection ([#1694](https://github.com/fromcode119/framework/pull/1694))

## [0.2.671] - 2026-11-30

### Fixed

- **push**: send a person's notification with high urgency ([#1692](https://github.com/fromcode119/framework/pull/1692))

## [0.2.670] - 2026-11-29

### Fixed

- **auth**: email about a new login only when the device or address is new ([#1690](https://github.com/fromcode119/framework/pull/1690))

## [0.2.669] - 2026-11-29

### Fixed

- **storefront**: let a plugin bundle import PushDevice ([#1688](https://github.com/fromcode119/framework/pull/1688))

## [0.2.668] - 2026-11-29

### Added

- **plugins**: choose which version of a plugin runs, from the marketplace, kept versions or a source's releases ([#1686](https://github.com/fromcode119/framework/pull/1686))

## [0.2.667] - 2026-11-29

### Added

- **plugins**: a new version that asks for more waits for approval; the running one keeps running ([#1684](https://github.com/fromcode119/framework/pull/1684))

## [0.2.666] - 2026-11-29

### Fixed

- **mcp**: an owner registering its own tool again replaces it ([#1682](https://github.com/fromcode119/framework/pull/1682))

### Changed

- A plugin release that cannot start rolls back instead of taking the platform down ([#1681](https://github.com/fromcode119/framework/pull/1681))

## [0.2.665] - 2026-11-29

### Fixed

- **plugins**: Approve & enable turns on a held plugin whose approvals are already complete ([#1679](https://github.com/fromcode119/framework/pull/1679))

## [0.2.664] - 2026-11-29

### Fixed

- **email**: declaring an email for the catalog needs no email capability ([#1677](https://github.com/fromcode119/framework/pull/1677))

## [0.2.663] - 2026-11-29

### Fixed

- **auth**: the two-factor security email names its catalog entry ([#1675](https://github.com/fromcode119/framework/pull/1675))

## [0.2.662] - 2026-11-29

### Fixed

- **email**: every platform alert in the email catalog, drawn the way it is sent ([#1673](https://github.com/fromcode119/framework/pull/1673))

## [0.2.661] - 2026-11-29

### Fixed

- **edge**: tell stopped scanners once a day, not every hour ([#1671](https://github.com/fromcode119/framework/pull/1671))

## [0.2.660] - 2026-11-28

### Fixed

- **admin**: name the sending extension and the stream on the email screens ([#1669](https://github.com/fromcode119/framework/pull/1669))

## [0.2.659] - 2026-11-28

### Added

- **email**: email log, email catalog with preview, bounce statuses ([#1667](https://github.com/fromcode119/framework/pull/1667))

## [0.2.658] - 2026-11-28

### Fixed

- **auth**: the confirm page's sign-in link keeps next after hydration ([#1665](https://github.com/fromcode119/framework/pull/1665))

## [0.2.657] - 2026-11-28

### Fixed

- **auth**: keep ?next through sign-up, email confirmation and sign-in ([#1663](https://github.com/fromcode119/framework/pull/1663))

## [0.2.656] - 2026-11-28

### Performance

- **core**: sign many media files in one call ([#1661](https://github.com/fromcode119/framework/pull/1661))

## [0.2.655] - 2026-11-27

### Fixed

- **media**: a signed address names its file in the path, the token in the query ([#1659](https://github.com/fromcode119/framework/pull/1659))
- **extension-builder**: never pack a symbolic link ([#1658](https://github.com/fromcode119/framework/pull/1658))

## [0.2.654] - 2026-11-27

### Fixed

- **frontend**: a /bg page is Bulgarian all the way through ([#1656](https://github.com/fromcode119/framework/pull/1656))

## [0.2.653] - 2026-11-27

### Fixed

- **api**: compress script and text uploads on the way out ([#1654](https://github.com/fromcode119/framework/pull/1654))
- **frontend**: the storefront document speaks the language its address names ([#1653](https://github.com/fromcode119/framework/pull/1653))

## [0.2.652] - 2026-11-27

### Added

- **core**: media.signedUrl hands out a stored file for minutes, served in parts ([#1650](https://github.com/fromcode119/framework/pull/1650))

### Fixed

- **cli**: stack up runs the latest release instead of the newest image on the machine ([#1649](https://github.com/fromcode119/framework/pull/1649))

## [0.2.651] - 2026-11-26

### Fixed

- **core**: a peer call from an isolated plugin is sent once, however often it is awaited ([#1647](https://github.com/fromcode119/framework/pull/1647))

## [0.2.650] - 2026-11-26

### Added

- **core**: name the peer method a request waited on, in the access log only ([#1645](https://github.com/fromcode119/framework/pull/1645))

## [0.2.649] - 2026-11-26

### Added

- **api**: the access log says where the time of a slow response went ([#1643](https://github.com/fromcode119/framework/pull/1643))

## [0.2.648] - 2026-11-25

### Added

- **core**: media.publicUrls resolves many files' addresses in one read ([#1641](https://github.com/fromcode119/framework/pull/1641))

## [0.2.647] - 2026-11-25

### Added

- **cli**: declared commands carry options, examples and group texts for --help ([#1636](https://github.com/fromcode119/framework/pull/1636))

### Fixed

- **core**: a person created by a concurrent request is kept, not a failed request ([#1639](https://github.com/fromcode119/framework/pull/1639))
- **integrations**: the shared queue and cache are the platform's, not a site's ([#1638](https://github.com/fromcode119/framework/pull/1638))

## [0.2.646] - 2026-11-25

### Fixed

- **security**: the dashboard is the platform's own state and does not appear inside a site ([#1635](https://github.com/fromcode119/framework/pull/1635))

## [0.2.645] - 2026-11-25

### Added

- **security**: a stopped scanner takes its whole IPv6 /64 with it ([#1633](https://github.com/fromcode119/framework/pull/1633))
- **cli**: extensions declare their own commands ([#1632](https://github.com/fromcode119/framework/pull/1632))

### Fixed

- **settings**: a site is told nothing of the platform's own settings ([#1631](https://github.com/fromcode119/framework/pull/1631))

## [0.2.644] - 2026-11-25

### Fixed

- **settings**: a platform setting cannot be changed from inside a site ([#1629](https://github.com/fromcode119/framework/pull/1629))

## [0.2.643] - 2026-11-25

### Added

- **mcp**: content.update can answer compactly ([#1627](https://github.com/fromcode119/framework/pull/1627))

## [0.2.642] - 2026-11-24

### Added

- **edge**: edge identity over mutual TLS, and a standalone edge for any site ([#1625](https://github.com/fromcode119/framework/pull/1625))

## [0.2.641] - 2026-11-24

### Fixed

- **core**: apple touch icon falls back to the theme favicon, not the platform mark ([#1623](https://github.com/fromcode119/framework/pull/1623))

## [0.2.640] - 2026-11-24

### Added

- **security**: list, keep and announce the addresses the gateway stops ([#1621](https://github.com/fromcode119/framework/pull/1621))

## [0.2.639] - 2026-11-24

### Fixed

- **react**: refresh a lifted default stylesheet older than the running bundle ([#1619](https://github.com/fromcode119/framework/pull/1619))
- **admin**: never print a related record as an object ([#1618](https://github.com/fromcode119/framework/pull/1618))

## [0.2.638] - 2026-11-24

### Added

- **gateway**: stop an address that keeps probing for scanner paths ([#1615](https://github.com/fromcode119/framework/pull/1615))

### Fixed

- **frontend**: a file share page is never indexed ([#1616](https://github.com/fromcode119/framework/pull/1616))

## [0.2.637] - 2026-11-24

### Fixed

- **gateway**: free the app connection when the visitor leaves before the answer ([#1613](https://github.com/fromcode119/framework/pull/1613))
- **admin**: a numeric column's header ends over its digits ([#1612](https://github.com/fromcode119/framework/pull/1612))

## [0.2.636] - 2026-11-23

### Added

- **frontend**: server-rendered head carries keywords, ownership checks and a social app id ([#1610](https://github.com/fromcode119/framework/pull/1610))

## [0.2.635] - 2026-11-22

### Added

- **frontend**: prefetch a plugin page entry by the block a page holds ([#1608](https://github.com/fromcode119/framework/pull/1608))

### Fixed

- **admin**: 'New Course' no longer reads 'New Cours' ([#1607](https://github.com/fromcode119/framework/pull/1607))

## [0.2.634] - 2026-11-22

### Added

- **admin**: a record too big for a card is one row that opens a drawer ([#1605](https://github.com/fromcode119/framework/pull/1605))
- **cli**: stack up warns when Docker's memory cannot hold another stack ([#1604](https://github.com/fromcode119/framework/pull/1604))
- **cli**: stack up --theme, and build theme honours THEMES_DIR ([#1599](https://github.com/fromcode119/framework/pull/1599))

### Fixed

- **cli**: a theme mounted on a stack brings its seed, so a new site gets a home page ([#1603](https://github.com/fromcode119/framework/pull/1603))
- platform themes say each site activates its own; a site with none says none is assigned; stack mounts a theme worktree ([#1602](https://github.com/fromcode119/framework/pull/1602))
- **admin**: saving a site says it was saved ([#1601](https://github.com/fromcode119/framework/pull/1601))
- **core**: a site's absolute link keeps the port the deployment is reached on ([#1600](https://github.com/fromcode119/framework/pull/1600))
- **admin**: /settings/integrations/<type> opens that integration instead of a missing collection ([#1598](https://github.com/fromcode119/framework/pull/1598))
- **ci**: extension release no longer dies of SIGPIPE when looking up the last tag ([#1597](https://github.com/fromcode119/framework/pull/1597))
- **admin**: a table in a record card ends at the card's edge on a phone ([#1596](https://github.com/fromcode119/framework/pull/1596))
- **cli**: a stack installs the packages its image lacks ([#1595](https://github.com/fromcode119/framework/pull/1595))

## [0.2.633] - 2026-11-21

### Fixed

- **admin**: a lone field under a long setting description runs to the row's end ([#1593](https://github.com/fromcode119/framework/pull/1593))

## [0.2.632] - 2026-11-21

### Added

- **admin**: QR code, camera scanner and label printing in the kit ([#1591](https://github.com/fromcode119/framework/pull/1591))

## [0.2.631] - 2026-11-21

### Fixed

- **core**: a plugin request carries the caller's cookies ([#1589](https://github.com/fromcode119/framework/pull/1589))

## [0.2.630] - 2026-11-21

### Fixed

- **admin**: a sheet or dialog opened from the selection bar covers the bar ([#1587](https://github.com/fromcode119/framework/pull/1587))
- **admin**: the section actions menu is a real button ([#1586](https://github.com/fromcode119/framework/pull/1586))
- **admin**: a copy button says Copy failed instead of throwing ([#1585](https://github.com/fromcode119/framework/pull/1585))

## [0.2.629] - 2026-11-21

### Fixed

- **admin**: console screens on a phone — tap targets, Activity header, settings text ([#1583](https://github.com/fromcode119/framework/pull/1583))

## [0.2.628] - 2026-11-21

### Added

- **admin**: PartsLine kit component ([#1581](https://github.com/fromcode119/framework/pull/1581))

### Fixed

- a plugin that needs a newer core is not installed until the core is updated ([#1573](https://github.com/fromcode119/framework/pull/1573))

## [0.2.627] - 2026-11-21

### Added

- **admin**: setup wizard and dashboard checklist on the console components ([#1579](https://github.com/fromcode119/framework/pull/1579))

## [0.2.626] - 2026-11-21

### Fixed

- **core**: the site name starts blank instead of a name nobody chose ([#1577](https://github.com/fromcode119/framework/pull/1577))

## [0.2.625] - 2026-11-21

### Fixed

- **admin**: the cannot-reach-server warning goes as soon as the server answers ([#1575](https://github.com/fromcode119/framework/pull/1575))
- **admin**: no Import on a collection whose records are not created by hand ([#1574](https://github.com/fromcode119/framework/pull/1574))

## [0.2.624] - 2026-11-21

### Fixed

- a plugin held for an old core comes back once the core is updated ([#1571](https://github.com/fromcode119/framework/pull/1571))
- **admin**: use a collection's declared singular label for New and Create ([#1570](https://github.com/fromcode119/framework/pull/1570))

## [0.2.623] - 2026-11-20

### Fixed

- **admin**: unlock prompt, locked data and More on the record page ([#1568](https://github.com/fromcode119/framework/pull/1568))

## [0.2.622] - 2026-11-20

### Fixed

- **react**: an account file group can say why its files are not downloadable yet ([#1566](https://github.com/fromcode119/framework/pull/1566))

## [0.2.621] - 2026-11-20

### Fixed

- **admin**: one colour for a record's state in the list, the header and its menu ([#1564](https://github.com/fromcode119/framework/pull/1564))
- customer account round 3 ([#1563](https://github.com/fromcode119/framework/pull/1563))

## [0.2.620] - 2026-11-20

### Fixed

- **admin**: full-width records, one scroller per menu, notification bar, unclipped table fields ([#1561](https://github.com/fromcode119/framework/pull/1561))

## [0.2.619] - 2026-11-20

### Fixed

- **admin**: one-bar calendar, one-track period choice, sub-menu open on its overview ([#1559](https://github.com/fromcode119/framework/pull/1559))
- **integrations**: say where a site's mail actually goes ([#1558](https://github.com/fromcode119/framework/pull/1558))

## [0.2.618] - 2026-11-20

### Added

- **admin**: ValueRow and Crumbs in the kit ([#1556](https://github.com/fromcode119/framework/pull/1556))

## [0.2.617] - 2026-11-20

### Added

- **admin**: one console design — kit components, tokens, sheets, page bars ([#1553](https://github.com/fromcode119/framework/pull/1553))

### Fixed

- **core**: a plugin held for a too-old core says the platform needs updating ([#1554](https://github.com/fromcode119/framework/pull/1554))

## [0.2.616] - 2026-11-20

### Fixed

- **admin**: controls that say what they do — reachable statuses, disabled actions, site timezone, zero/empty labels ([#1551](https://github.com/fromcode119/framework/pull/1551))

## [0.2.615] - 2026-11-20

### Fixed

- **core**: a release that removes a field removes it from the console too ([#1549](https://github.com/fromcode119/framework/pull/1549))
- **dev**: keep the Turbopack dev cache in memory ([#1548](https://github.com/fromcode119/framework/pull/1548))

## [0.2.614] - 2026-11-20

### Fixed

- **database**: keep the api running when Postgres closes a connection ([#1546](https://github.com/fromcode119/framework/pull/1546))

## [0.2.613] - 2026-11-20

### Fixed

- **backup**: write the PostgreSQL dump compressed ([#1544](https://github.com/fromcode119/framework/pull/1544))

## [0.2.612] - 2026-11-20

### Fixed

- **backup**: put the database dump into the system archive on image installations, and stop the update dialog promising a backup it does not make ([#1542](https://github.com/fromcode119/framework/pull/1542))

## [0.2.611] - 2026-11-20

### Fixed

- **backup**: keep the database password out of the dump command and log, and stop one unreadable table or folder from failing the backup ([#1540](https://github.com/fromcode119/framework/pull/1540))

## [0.2.610] - 2026-11-19

### Fixed

- events.once for isolated plugins, single-site writes, site adoption, sign-up email notice ([#1538](https://github.com/fromcode119/framework/pull/1538))
- **dev**: give the dev console and storefront the site domain ([#1537](https://github.com/fromcode119/framework/pull/1537))
- **frontend**: run the storefront dev server on Turbopack ([#1536](https://github.com/fromcode119/framework/pull/1536))
- **admin**: run the dev server on Turbopack so it fits its memory limit ([#1535](https://github.com/fromcode119/framework/pull/1535))

## [0.2.609] - 2026-11-19

### Fixed

- **plugins**: reload a plugin whose code never loaded instead of enabling its bare manifest ([#1532](https://github.com/fromcode119/framework/pull/1532))
- **cli**: stack up builds the plugin worktrees it mounts ([#1531](https://github.com/fromcode119/framework/pull/1531))

## [0.2.608] - 2026-11-19

### Added

- **sdk**: export zod from the server SDK so plugins can declare event contracts ([#1529](https://github.com/fromcode119/framework/pull/1529))

### Fixed

- **cli**: stack runs worktree source for admin/storefront, mounts the mirror read-only, never pulls an implicit tag ([#1528](https://github.com/fromcode119/framework/pull/1528))
- **admin**: a plugin awaiting approval no longer overflows its row ([#1527](https://github.com/fromcode119/framework/pull/1527))
- **cli**: refuse the shared checkout, and leave nothing behind on a failed start ([#1526](https://github.com/fromcode119/framework/pull/1526))
- **cli**: make a stack usable by several sessions at once ([#1524](https://github.com/fromcode119/framework/pull/1524))

## [0.2.607] - 2026-11-18

### Added

- **cli**: start a stack from a captured template instead of the wizard ([#1523](https://github.com/fromcode119/framework/pull/1523))
- **cli**: fromcode stack — a throwaway platform for one worktree ([#1521](https://github.com/fromcode119/framework/pull/1521))

### Fixed

- **compose**: share one image tag across local projects ([#1520](https://github.com/fromcode119/framework/pull/1520))

### Changed

- Framework foundation: event contracts, visible failures + retry, capability registry, idempotency, core-version gate ([#1522](https://github.com/fromcode119/framework/pull/1522))

## [0.2.606] - 2026-11-18

### Added

- **frontend**: og:type from the head-data provider ([#1517](https://github.com/fromcode119/framework/pull/1517))

### Fixed

- **admin**: a field that names its values reads by their labels, whatever its type ([#1518](https://github.com/fromcode119/framework/pull/1518))
- **admin**: an upload field of the media library gets the media picker ([#1516](https://github.com/fromcode119/framework/pull/1516))

## [0.2.605] - 2026-11-18

### Fixed

- **admin**: a relationship on a record page reads by name, not by id ([#1514](https://github.com/fromcode119/framework/pull/1514))

## [0.2.604] - 2026-11-18

### Fixed

- **admin**: hand a table row key on as written, not percent-encoded ([#1512](https://github.com/fromcode119/framework/pull/1512))

## [0.2.603] - 2026-11-17

### Changed

- Product record: the console's own controls, measured against the reference ([#1510](https://github.com/fromcode119/framework/pull/1510))

## [0.2.602] - 2026-11-17

### Fixed

- **admin**: a fact row wraps instead of squeezing on a narrow card ([#1508](https://github.com/fromcode119/framework/pull/1508))

## [0.2.601] - 2026-11-17

### Fixed

- **admin**: a section with a table says how many it holds again ([#1506](https://github.com/fromcode119/framework/pull/1506))

## [0.2.600] - 2026-11-17

### Added

- **admin**: plugins get the console's empty state ([#1504](https://github.com/fromcode119/framework/pull/1504))

## [0.2.599] - 2026-11-17

### Added

- **admin**: the console says "there is nothing here" in one voice ([#1502](https://github.com/fromcode119/framework/pull/1502))

## [0.2.598] - 2026-11-17

### Fixed

- **admin**: every card head is one band again ([#1500](https://github.com/fromcode119/framework/pull/1500))

## [0.2.597] - 2026-11-17

### Added

- **admin**: a record page waits in its own shape instead of saying its fields are empty ([#1497](https://github.com/fromcode119/framework/pull/1497))

### Fixed

- **admin**: the loading shape draws cards, not bars on the page ([#1498](https://github.com/fromcode119/framework/pull/1498))

## [0.2.596] - 2026-11-17

### Added

- **admin**: a row keeps its name while the table scrolls sideways ([#1495](https://github.com/fromcode119/framework/pull/1495))

## [0.2.595] - 2026-11-16

### Added

- **admin**: a table says what it is narrowed to ([#1493](https://github.com/fromcode119/framework/pull/1493))

### Fixed

- **tsmi**: an interrupted build puts the sources back ([#1491](https://github.com/fromcode119/framework/pull/1491))

## [0.2.594] - 2026-11-16

### Added

- **admin**: a screen can declare how its data table reads ([#1490](https://github.com/fromcode119/framework/pull/1490))

## [0.2.593] - 2026-11-16

### Added

- **admin**: record tables arranged from their values, named from the dictionary ([#1488](https://github.com/fromcode119/framework/pull/1488))
- **admin**: a declared column is drawn, and the table carries its head and its foot ([#1487](https://github.com/fromcode119/framework/pull/1487))

## [0.2.592] - 2026-11-16

### Added

- **admin**: a table in a record is framed like a table ([#1485](https://github.com/fromcode119/framework/pull/1485))
- **admin**: a field names the columns a table of its value draws ([#1481](https://github.com/fromcode119/framework/pull/1481))
- **admin**: a chip input, so several short values stop needing a form ([#1479](https://github.com/fromcode119/framework/pull/1479))

### Fixed

- **core**: the note under a row speaks the console's language ([#1484](https://github.com/fromcode119/framework/pull/1484))
- **admin**: a chip is read at the strength of the text beside it ([#1483](https://github.com/fromcode119/framework/pull/1483))
- **core**: a field declares the row options the console already reads ([#1482](https://github.com/fromcode119/framework/pull/1482))
- **admin**: a table in a record says its range, carries its toolbar, and shows every row's way in ([#1480](https://github.com/fromcode119/framework/pull/1480))

## [0.2.591] - 2026-11-16

### Added

- **admin**: the menu lists WORK, and a plugin may have no row at all ([#1476](https://github.com/fromcode119/framework/pull/1476))
- **admin**: the editor is measured like the record, and a section says how much it holds ([#1471](https://github.com/fromcode119/framework/pull/1471))
- **admin**: the console moves when it opens something, and short lists read as chips ([#1467](https://github.com/fromcode119/framework/pull/1467))
- **admin**: a field declares rows, and the framework draws them ([#1464](https://github.com/fromcode119/framework/pull/1464))

### Fixed

- **admin**: a console control is 32px ([#1477](https://github.com/fromcode119/framework/pull/1477))
- **admin**: a section is counted only when there is something to count ([#1475](https://github.com/fromcode119/framework/pull/1475))
- **admin**: an area reads as one line per plugin ([#1474](https://github.com/fromcode119/framework/pull/1474))
- **admin**: the section count means something, sits by its name, and the radius claim is withdrawn ([#1473](https://github.com/fromcode119/framework/pull/1473))
- **admin**: the console has two weights, and 12px is the floor ([#1472](https://github.com/fromcode119/framework/pull/1472))
- **admin**: the record's name is the head of the first card, not a card of its own ([#1470](https://github.com/fromcode119/framework/pull/1470))
- **admin**: the last of the console's third weight, and two rows left off the rhythm ([#1469](https://github.com/fromcode119/framework/pull/1469))
- **admin**: one type scale for the record page, and a flat leading instead of ratios ([#1468](https://github.com/fromcode119/framework/pull/1468))
- **admin**: an empty section names its rows instead of apologising ([#1466](https://github.com/fromcode119/framework/pull/1466))
- **admin**: the edit dialog belongs over the page, not inside the card ([#1465](https://github.com/fromcode119/framework/pull/1465))

## [0.2.590] - 2026-11-15

### Added

- **admin**: the collection list reads like a record, not a spreadsheet ([#1461](https://github.com/fromcode119/framework/pull/1461))
- **admin**: walk the console without the mouse — G, then the section's key ([#1459](https://github.com/fromcode119/framework/pull/1459))

### Fixed

- **admin**: inside a site, the one address for people opens the list this scope has ([#1458](https://github.com/fromcode119/framework/pull/1458))
- **admin**: a section opens a page it actually has ([#1457](https://github.com/fromcode119/framework/pull/1457))
- **ci**: extension release moves every *Release stamp with the version ([#1455](https://github.com/fromcode119/framework/pull/1455))
- the console's own history reads in the console's language ([#1454](https://github.com/fromcode119/framework/pull/1454))
- **admin**: a settings section reads as a section, and a stacked control takes its row ([#1453](https://github.com/fromcode119/framework/pull/1453))
- **admin**: the area wears its own mark, Settings stays while searching, menu type as measured ([#1452](https://github.com/fromcode119/framework/pull/1452))
- **admin**: a recorded value too big to read is searched, not printed ([#1451](https://github.com/fromcode119/framework/pull/1451))
- **core**: the menu is filed by the area a plugin declares, not by the plugin ([#1449](https://github.com/fromcode119/framework/pull/1449))
- **admin**: one gap between stacked cards, on every screen ([#1448](https://github.com/fromcode119/framework/pull/1448))
- **admin**: the page header spans the content column on every screen, not two ([#1447](https://github.com/fromcode119/framework/pull/1447))
- **admin**: one spacing on a record — cards, heads and a plugin's panel ([#1446](https://github.com/fromcode119/framework/pull/1446))

### Changed

- Една скала за контролите в цялата конзола ([#1462](https://github.com/fromcode119/framework/pull/1462))
- One list of the people a site knows, instead of two ([#1456](https://github.com/fromcode119/framework/pull/1456))
- Name the card that holds the record itself ([#1445](https://github.com/fromcode119/framework/pull/1445))
- Console layout: one rhythm, full-width records, a menu that follows the page ([#1444](https://github.com/fromcode119/framework/pull/1444))

## [0.2.589] - 2026-11-14

### Fixed

- **admin**: the site row's actions wrap instead of running off the card ([#1442](https://github.com/fromcode119/framework/pull/1442))

## [0.2.588] - 2026-11-14

### Fixed

- **api**: searching a list by a related record no longer fails the whole list ([#1440](https://github.com/fromcode119/framework/pull/1440))

## [0.2.587] - 2026-11-14

### Fixed

- **admin**: the dashboard and the platform screens keep one rhythm ([#1438](https://github.com/fromcode119/framework/pull/1438))
- **admin**: the user forms keep the console's own column and padding ([#1437](https://github.com/fromcode119/framework/pull/1437))

## [0.2.586] - 2026-11-14

### Fixed

- **admin**: the collection screens keep the console's own rhythm ([#1435](https://github.com/fromcode119/framework/pull/1435))

## [0.2.585] - 2026-11-14

### Fixed

- **admin**: users, people, roles and the remaining screens in the new look ([#1433](https://github.com/fromcode119/framework/pull/1433))

## [0.2.584] - 2026-11-14

### Fixed

- **admin**: settings, plugin and theme screens match the agreed layout ([#1430](https://github.com/fromcode119/framework/pull/1430))

## [0.2.583] - 2026-11-14

### Added

- **admin**: one quiet look for settings, plugin and theme screens ([#1427](https://github.com/fromcode119/framework/pull/1427))

### Fixed

- **updater**: never restart a rolling deployment on its own ([#1429](https://github.com/fromcode119/framework/pull/1429))

## [0.2.582] - 2026-11-14

### Fixed

- **updater**: keep why an update restarted instead of rolling ([#1425](https://github.com/fromcode119/framework/pull/1425))

## [0.2.581] - 2026-11-14

### Fixed

- **admin**: list upkeep pages under Settings on their own lines ([#1423](https://github.com/fromcode119/framework/pull/1423))

## [0.2.580] - 2026-11-14

### Added

- **admin**: minimal record page — header card, ⋯ menu, "Още" sections, cards edited in place ([#1420](https://github.com/fromcode119/framework/pull/1420))

### Fixed

- **ci**: release job discards its own manifest edit before landing on the commit ([#1421](https://github.com/fromcode119/framework/pull/1421))

## [0.2.579] - 2026-11-13

### Fixed

- **ssr**: render with the request locale so prices match the browser ([#1418](https://github.com/fromcode119/framework/pull/1418))
- **ci**: sign the extension release commit so Sources builds it ([#1417](https://github.com/fromcode119/framework/pull/1417))

## [0.2.578] - 2026-11-13

### Fixed

- **i18n**: a translation fallback is interpolated, so a plugin's own copy is not read raw ([#1416](https://github.com/fromcode119/framework/pull/1416))
- **react**: the bridge carries DebouncedSearchController, so it is not exported as undefined ([#1414](https://github.com/fromcode119/framework/pull/1414))

## [0.2.577] - 2026-11-13

### Fixed

- **admin**: number fields take typed decimals; record parts read in the console's language ([#1412](https://github.com/fromcode119/framework/pull/1412))
- **admin**: a searchable select must not re-filter what its owner searched for ([#1411](https://github.com/fromcode119/framework/pull/1411))
- **deploy**: the log driver is a setting, so a dev machine can start the stack ([#1410](https://github.com/fromcode119/framework/pull/1410))
- **frontend**: name the component when hydration falls back ([#1406](https://github.com/fromcode119/framework/pull/1406))

## [0.2.576] - 2026-11-13

### Fixed

- **updates**: see a new release within minutes, and check for real on demand ([#1404](https://github.com/fromcode119/framework/pull/1404))

## [0.2.575] - 2026-11-13

### Fixed

- **runtime**: the public sdk/admin stand-in declares every name the admin exports ([#1401](https://github.com/fromcode119/framework/pull/1401))

## [0.2.574] - 2026-11-13

### Fixed

- **admin**: every number field is the stepper, not only the few that declare a whole step ([#1399](https://github.com/fromcode119/framework/pull/1399))
- **admin**: no lone lock above a locked field that has no label and cannot be unlocked ([#1397](https://github.com/fromcode119/framework/pull/1397))

## [0.2.573] - 2026-11-13

### Fixed

- one deployer at a time, plugin admin controls guarded in CI, text areas follow their rows ([#1395](https://github.com/fromcode119/framework/pull/1395))
- **integrity**: a git checkout is neither stamped nor verified ([#1394](https://github.com/fromcode119/framework/pull/1394))

## [0.2.572] - 2026-11-13

### Added

- **admin**: a record reads as one thing — field levels, one field size, linked records and actions inside the record ([#1392](https://github.com/fromcode119/framework/pull/1392))

## [0.2.571] - 2026-11-12

### Fixed

- **auth**: a password reset lifts the login lock, and a locked refusal is logged ([#1389](https://github.com/fromcode119/framework/pull/1389))

## [0.2.570] - 2026-11-12

### Added

- **mcp**: people tools — list, get and update a person's profile ([#1388](https://github.com/fromcode119/framework/pull/1388))

## [0.2.569] - 2026-11-12

### Fixed

- **auth**: the console sign-in names the host's owner ([#1387](https://github.com/fromcode119/framework/pull/1387))

## [0.2.568] - 2026-11-12

### Fixed

- **auth**: off a site, read only the platform's own setting row ([#1386](https://github.com/fromcode119/framework/pull/1386))

## [0.2.567] - 2026-11-12

### Added

- **admin**: redesigned console sign-in, two-step, forgot and reset screens ([#1384](https://github.com/fromcode119/framework/pull/1384))
- **brand**: Fromcode Framework wordmark on the login page and starter hero ([#1383](https://github.com/fromcode119/framework/pull/1383))
- **brand**: Fromcode Framework mark as the platform icon and README logo ([#1382](https://github.com/fromcode119/framework/pull/1382))

## [0.2.566] - 2026-11-11

### Fixed

- **updater**: stop recreating db, redis and the edge on every update ([#1380](https://github.com/fromcode119/framework/pull/1380))

## [0.2.565] - 2026-11-11

### Fixed

- **updater**: hold the edge's command back with its image, and fail a crash-looping service ([#1378](https://github.com/fromcode119/framework/pull/1378))

## [0.2.564] - 2026-11-11

### Fixed

- **runtime**: cut the platform's resident memory on a small server ([#1376](https://github.com/fromcode119/framework/pull/1376))
- **monitoring**: announce a full disk or memory only on two checks in a row, and clear it 5 points below ([#1375](https://github.com/fromcode119/framework/pull/1375))

## [0.2.563] - 2026-11-10

### Fixed

- **frontend**: drop the prose fallback for empty content in DynamicContentClient ([#1372](https://github.com/fromcode119/framework/pull/1372))

## [0.2.562] - 2026-11-10

### Fixed

- **frontend**: render the prose fallback only for non-empty stored content ([#1368](https://github.com/fromcode119/framework/pull/1368))
- **runtime**: write the import map before the host import, so Firefox hydrates ([#1366](https://github.com/fromcode119/framework/pull/1366))
- **frontend**: answer 400 for a path whose percent-encoding does not decode ([#1365](https://github.com/fromcode119/framework/pull/1365))
- **updater**: apply the release's compose files on self-update ([#1363](https://github.com/fromcode119/framework/pull/1363))
- **plugin-host**: idle deadline per invocation, with a total ceiling ([#1364](https://github.com/fromcode119/framework/pull/1364))

## [0.2.561] - 2026-11-10

### Added

- **account**: overview header and stat tiles to the account design ([#1343](https://github.com/fromcode119/framework/pull/1343))

## [0.2.560] - 2026-11-10

### Fixed

- **core**: a plugin request is cut off when it goes quiet, not while it works ([#1360](https://github.com/fromcode119/framework/pull/1360))

## [0.2.559] - 2026-11-10

### Performance

- **frontend**: share site-wide payloads with requests that carry a query ([#1358](https://github.com/fromcode119/framework/pull/1358))

## [0.2.558] - 2026-11-09

### Fixed

- **frontend**: count an evicted memo partition once ([#1356](https://github.com/fromcode119/framework/pull/1356))
- **frontend**: bound the memo's partitions and drop empty ones ([#1355](https://github.com/fromcode119/framework/pull/1355))

### Performance

- **frontend**: bound the site revision memo per function and site ([#1353](https://github.com/fromcode119/framework/pull/1353))

## [0.2.557] - 2026-11-09

### Performance

- **frontend**: start the page route beside the visibility check ([#1351](https://github.com/fromcode119/framework/pull/1351))

## [0.2.556] - 2026-11-09

### Added

- **notifications**: let each person switch off the alerts and emails they receive ([#1339](https://github.com/fromcode119/framework/pull/1339))

## [0.2.555] - 2026-11-09

### Fixed

- **admin**: render user-account pages full-width like the rest of the console ([#1341](https://github.com/fromcode119/framework/pull/1341))
- **arch-guard**: fail every extension that writes a versioned api path ([#1342](https://github.com/fromcode119/framework/pull/1342))

### Performance

- **scheduler**: spread cron tasks across the minute instead of firing them all at once ([#1344](https://github.com/fromcode119/framework/pull/1344))

## [0.2.554] - 2026-11-09

### Performance

- **core**: answer a plugin's tenants.current() from its own invocation ([#1336](https://github.com/fromcode119/framework/pull/1336))

## [0.2.553] - 2026-11-09

### Added

- **updates**: install newer marketplace plugin versions automatically ([#1334](https://github.com/fromcode119/framework/pull/1334))

## [0.2.552] - 2026-11-09

### Performance

- **api**: ask which collections hold a path in one statement; time the read route ([#1332](https://github.com/fromcode119/framework/pull/1332))

## [0.2.551] - 2026-11-08

### Performance

- **api**: ask which collections hold a path eight at a time ([#1330](https://github.com/fromcode119/framework/pull/1330))
- **api**: say what each middleware of the request chain spent ([#1329](https://github.com/fromcode119/framework/pull/1329))

## [0.2.550] - 2026-11-08

### Performance

- **core**: time the host's side of a plugin's calls back to the platform ([#1327](https://github.com/fromcode119/framework/pull/1327))
- **api**: start a page contract's match together with the priority scan ([#1326](https://github.com/fromcode119/framework/pull/1326))

## [0.2.549] - 2026-11-08

### Performance

- **core**: keep a platform setting once it is read ([#1324](https://github.com/fromcode119/framework/pull/1324))

## [0.2.548] - 2026-11-08

### Performance

- **api**: say where a request's time went, in Server-Timing ([#1322](https://github.com/fromcode119/framework/pull/1322))

## [0.2.547] - 2026-11-08

### Fixed

- **frontend**: retire replaced render worlds on single-site installs; trim to a lowered cap ([#1320](https://github.com/fromcode119/framework/pull/1320))

## [0.2.546] - 2026-11-08

### Added

- **account**: full-width shell, header beside the menu, chip menu on phones ([#1318](https://github.com/fromcode119/framework/pull/1318))

### Performance

- **api**: a REST write to a collection that affects no page keeps the site revision ([#1317](https://github.com/fromcode119/framework/pull/1317))

## [0.2.545] - 2026-11-08

### Fixed

- **i18n**: let plugin languages beyond the bundle reach the browser ([#1315](https://github.com/fromcode119/framework/pull/1315))

## [0.2.544] - 2026-11-08

### Fixed

- **admin**: the sidebar stays in view on desktop when the console runs right to left ([#1313](https://github.com/fromcode119/framework/pull/1313))

## [0.2.543] - 2026-11-08

### Added

- **admin**: the console in 43 languages, laid out right to left for Arabic and Hebrew ([#1310](https://github.com/fromcode119/framework/pull/1310))

### Fixed

- **cli**: plugin install/update go through the running platform ([#1311](https://github.com/fromcode119/framework/pull/1311))

## [0.2.542] - 2026-11-07

### Fixed

- **api**: a region locale reads its language's translation ([#1308](https://github.com/fromcode119/framework/pull/1308))

## [0.2.541] - 2026-11-07

### Added

- **core**: translations keyed by language and script, three-letter languages read ([#1306](https://github.com/fromcode119/framework/pull/1306))

## [0.2.540] - 2026-11-07

### Fixed

- **admin**: open the console on the admin, not the assistant, when no choice is stored ([#1304](https://github.com/fromcode119/framework/pull/1304))

## [0.2.539] - 2026-11-07

### Fixed

- **admin**: give the API URL setting a control in Settings → General ([#1302](https://github.com/fromcode119/framework/pull/1302))

## [0.2.538] - 2026-11-07

### Fixed

- **certificates**: list a single-site install's domain aliases ([#1300](https://github.com/fromcode119/framework/pull/1300))

## [0.2.537] - 2026-11-07

### Fixed

- **gateway**: a single-site install's domain aliases are routed and certified ([#1298](https://github.com/fromcode119/framework/pull/1298))

## [0.2.536] - 2026-11-07

### Fixed

- **core**: a public asset address never names the internal api ([#1296](https://github.com/fromcode119/framework/pull/1296))

## [0.2.535] - 2026-11-07

### Fixed

- **config**: never load .env.example as runtime config ([#1294](https://github.com/fromcode119/framework/pull/1294))

## [0.2.534] - 2026-11-07

### Fixed

- **api**: a field can say it is not a page's address ([#1292](https://github.com/fromcode119/framework/pull/1292))

## [0.2.533] - 2026-11-07

### Fixed

- **core**: storefront on an updated install no longer calls itself as the api ([#1290](https://github.com/fromcode119/framework/pull/1290))

## [0.2.532] - 2026-11-07

### Fixed

- **api**: admin reset links land where the admin URL says the console is ([#1288](https://github.com/fromcode119/framework/pull/1288))
- **core**: domains come only from Settings, never from the environment ([#1287](https://github.com/fromcode119/framework/pull/1287))

## [0.2.531] - 2026-11-07

### Fixed

- **redirects**: list every rule — search, pages, total; edit target ([#1285](https://github.com/fromcode119/framework/pull/1285))

## [0.2.530] - 2026-11-07

### Fixed

- access log for the api and the gateway ([#1281](https://github.com/fromcode119/framework/pull/1281))
- **react**: let an account panel refresh the menu counts after it changes something ([#1283](https://github.com/fromcode119/framework/pull/1283))
- **react**: keep plugin slot components apart when minified names collide ([#1282](https://github.com/fromcode119/framework/pull/1282))

## [0.2.529] - 2026-11-06

### Added

- **account**: forgot-password from Sign-in & security — email a reset link to the account's own address ([#1279](https://github.com/fromcode119/framework/pull/1279))

## [0.2.528] - 2026-11-06

### Fixed

- **themes**: never offer or install an older marketplace version as an update ([#1277](https://github.com/fromcode119/framework/pull/1277))

## [0.2.527] - 2026-11-06

### Added

- **account**: section summaries — menu counts, tile lines and a who line from contributors ([#1275](https://github.com/fromcode119/framework/pull/1275))

## [0.2.526] - 2026-11-06

### Fixed

- **arch-guard**: recognise Expo Router route files ([#1272](https://github.com/fromcode119/framework/pull/1272))
- **core**: take a plugin release's publicListing on hot refresh ([#1273](https://github.com/fromcode119/framework/pull/1273))

## [0.2.525] - 2026-11-06

### Added

- **api**: collections declare publicListing; the framework applies Visibility to visitor reads ([#1270](https://github.com/fromcode119/framework/pull/1270))

### Fixed

- **core**: PublicListing.field() is typed as a collection field ([#1269](https://github.com/fromcode119/framework/pull/1269))
- **admin**: offer a theme update only when the marketplace version is newer ([#1268](https://github.com/fromcode119/framework/pull/1268))

## [0.2.524] - 2026-11-06

### Added

- **sdk**: PublicListing — one rule for where a published record is listed ([#1265](https://github.com/fromcode119/framework/pull/1265))

### Fixed

- **core**: a plugin update always replaces the process running the old code ([#1264](https://github.com/fromcode119/framework/pull/1264))

## [0.2.523] - 2026-11-06

### Performance

- **frontend**: sign-in and 404 visits keep the site's cached pages (0.2.523) ([#1266](https://github.com/fromcode119/framework/pull/1266))

## [0.2.522] - 2026-11-06

### Added

- **account**: who block, profile group last, files under documents ([#1261](https://github.com/fromcode119/framework/pull/1261))

### Fixed

- **account**: only a 401 sends to sign in; plugins prefetch their record pages ([#1262](https://github.com/fromcode119/framework/pull/1262))

## [0.2.521] - 2026-11-06

### Fixed

- **auth**: a ?preview=1 page keeps the administrator for its own browser requests ([#1259](https://github.com/fromcode119/framework/pull/1259))

## [0.2.520] - 2026-11-06

### Added

- **frontend**: a page opened with ?preview=1 says it is a preview ([#1257](https://github.com/fromcode119/framework/pull/1257))

## [0.2.519] - 2026-11-06

### Fixed

- **cli**: updater rolls the gateway behind an edge even in restart mode ([#1255](https://github.com/fromcode119/framework/pull/1255))

### Performance

- **frontend**: share page resolves; a framework page is no 404 ([#1254](https://github.com/fromcode119/framework/pull/1254))

## [0.2.518] - 2026-11-06

### Added

- **account**: grouped nav, search, merged sign-in & security ([#1247](https://github.com/fromcode119/framework/pull/1247))

### Fixed

- **auth**: an administrator signed in on the storefront sees it as a visitor ([#1252](https://github.com/fromcode119/framework/pull/1252))
- **gateway**: keep serving HTTPS when the gateway restarts before the api ([#1251](https://github.com/fromcode119/framework/pull/1251))

### Performance

- **core**: writes to collections no page reads keep the content revision ([#1249](https://github.com/fromcode119/framework/pull/1249))

## [0.2.517] - 2026-11-06

### Fixed

- **cli**: the updater moves itself to each version, and swaps the gateway after the api ([#1248](https://github.com/fromcode119/framework/pull/1248))

## [0.2.516] - 2026-11-06

### Fixed

- **cli**: updater copies a network_mode none service without endpoint settings ([#1245](https://github.com/fromcode119/framework/pull/1245))

### Performance

- **frontend**: site-wide render inputs once per site revision; render host IPC by reference ([#1244](https://github.com/fromcode119/framework/pull/1244))

## [0.2.515] - 2026-11-06

### Performance

- **api**: a path no table holds skips the collection's REST finds ([#1242](https://github.com/fromcode119/framework/pull/1242))

## [0.2.514] - 2026-11-06

### Added

- **cli**: updater rolls each app with no gap, like the deploy command ([#1240](https://github.com/fromcode119/framework/pull/1240))

### Performance

- **frontend**: a storefront miss resolves once instead of three times ([#1238](https://github.com/fromcode119/framework/pull/1238))
- **frontend**: keep a theme's stamped css and boot script in memory ([#1239](https://github.com/fromcode119/framework/pull/1239))
- **frontend**: break theme render into Server-Timing sub-phases ([#1237](https://github.com/fromcode119/framework/pull/1237))

## [0.2.513] - 2026-11-06

### Performance

- **api**: ask readability only of collections a path could match ([#1235](https://github.com/fromcode119/framework/pull/1235))

## [0.2.512] - 2026-11-06

### Performance

- **api**: serialize the i18n bundle once per translation change ([#1233](https://github.com/fromcode119/framework/pull/1233))
- **api**: ask collections in parallel chunks when resolving a path ([#1232](https://github.com/fromcode119/framework/pull/1232))

## [0.2.511] - 2026-11-06

### Fixed

- **api**: a single-site Postgres install can save people and media ([#1229](https://github.com/fromcode119/framework/pull/1229))

### Performance

- **frontend**: fetch each site payload once per storefront request ([#1231](https://github.com/fromcode119/framework/pull/1231))
- **frontend**: report storefront document render phases as Server-Timing ([#1228](https://github.com/fromcode119/framework/pull/1228))

## [0.2.510] - 2026-11-06

### Fixed

- **account**: a signed-in account without a person record reaches its account ([#1226](https://github.com/fromcode119/framework/pull/1226))

## [0.2.509] - 2026-11-06

### Fixed

- **auth**: the sign-in form stays busy until the next page loads ([#1224](https://github.com/fromcode119/framework/pull/1224))

## [0.2.508] - 2026-11-06

### Added

- **redirects**: a rule can answer 410 Gone ([#1222](https://github.com/fromcode119/framework/pull/1222))

## [0.2.507] - 2026-11-06

### Fixed

- **storage**: local uploads start from the uploads root, so a site's files land in its own folder ([#1220](https://github.com/fromcode119/framework/pull/1220))

## [0.2.506] - 2026-11-05

### Fixed

- **arch-guard**: no-window-globals scans plugin ui code, ignores strings ([#1218](https://github.com/fromcode119/framework/pull/1218))
- **auth**: sign-in, registration and account are site pages, not theme pages ([#1217](https://github.com/fromcode119/framework/pull/1217))
- **react**: a signed-in customer is no longer sent from the account back to /login ([#1216](https://github.com/fromcode119/framework/pull/1216))

## [0.2.505] - 2026-11-05

### Fixed

- **runtime**: never parse an extension bundle before the import map exists ([#1214](https://github.com/fromcode119/framework/pull/1214))

## [0.2.504] - 2026-11-05

### Added

- **media**: an overlay can start from an upload day ([#1212](https://github.com/fromcode119/framework/pull/1212))

### Fixed

- **admin**: marketplace search crashed on an entry without a description ([#1209](https://github.com/fromcode119/framework/pull/1209))
- **runtime**: name the lucide namespace file by the host it imports ([#1210](https://github.com/fromcode119/framework/pull/1210))
- **react**: the framework sign-in shell speaks the site's language ([#1208](https://github.com/fromcode119/framework/pull/1208))

## [0.2.503] - 2026-11-05

### Added

- **runtime**: remove the window module registry ([#1202](https://github.com/fromcode119/framework/pull/1202))

## [0.2.502] - 2026-11-05

### Fixed

- **frontend**: /login and /account work on a site whose theme seeds neither page ([#1205](https://github.com/fromcode119/framework/pull/1205))

## [0.2.501] - 2026-11-05

### Added

- **media**: image overlays for extensions, made and cached from the original ([#1203](https://github.com/fromcode119/framework/pull/1203))

## [0.2.500] - 2026-11-05

### Added

- **runtime**: theme bundles import bare specifiers through the runtime import map ([#1200](https://github.com/fromcode119/framework/pull/1200))

## [0.2.499] - 2026-11-05

### Fixed

- **runtime**: a storefront page under /admin is not the console ([#1198](https://github.com/fromcode119/framework/pull/1198))

## [0.2.498] - 2026-11-05

### Added

- **runtime**: runtime modules through an ES host module, not window ([#1195](https://github.com/fromcode119/framework/pull/1195))

## [0.2.497] - 2026-11-05

### Added

- **frontend**: hreflang alternates for every enabled locale ([#1194](https://github.com/fromcode119/framework/pull/1194))
- **frontend**: serve plugin public files at any depth and in every feed format ([#1193](https://github.com/fromcode119/framework/pull/1193))

### Fixed

- **admin**: judge field conditions on what the controls show ([#1192](https://github.com/fromcode119/framework/pull/1192))

## [0.2.496] - 2026-11-05

### Fixed

- **core**: drop the __FC_PAGE_PREFETCH__ legacy alias ([#1190](https://github.com/fromcode119/framework/pull/1190))

## [0.2.495] - 2026-11-04

### Fixed

- **core**: load a source theme's page-contract overrides through its own @theme alias ([#1188](https://github.com/fromcode119/framework/pull/1188))
- **frontend**: drop the window.process shim and the unused BrowserStateRuntimeBuilder ([#1187](https://github.com/fromcode119/framework/pull/1187))
- **sdk**: the browser SDK carries RuntimeBootHintConstants ([#1186](https://github.com/fromcode119/framework/pull/1186))

## [0.2.494] - 2026-11-04

### Added

- **arch-guard**: no-window-globals guard ([#1183](https://github.com/fromcode119/framework/pull/1183))

### Fixed

- **runtime**: lock the runtime module registry and move the pre-boot queue off window ([#1184](https://github.com/fromcode119/framework/pull/1184))
- **runtime**: page data and render location without writable globals ([#1182](https://github.com/fromcode119/framework/pull/1182))

## [0.2.493] - 2026-11-04

### Fixed

- **runtime**: page globals carry the framework's prefix, not a release name ([#1180](https://github.com/fromcode119/framework/pull/1180))

## [0.2.492] - 2026-11-04

### Fixed

- **cli**: edge retries its only gateway when a connection to it is lost ([#1178](https://github.com/fromcode119/framework/pull/1178))

## [0.2.491] - 2026-11-04

### Fixed

- **cli**: edge keeps its last gateway when every health check fails ([#1176](https://github.com/fromcode119/framework/pull/1176))

## [0.2.490] - 2026-11-04

### Added

- **admin**: trailing slot on sidebar menu items ([#1174](https://github.com/fromcode119/framework/pull/1174))

## [0.2.489] - 2026-11-04

### Added

- **storefront**: a plugin's own page arrives with its records ([#1172](https://github.com/fromcode119/framework/pull/1172))

## [0.2.488] - 2026-11-04

### Fixed

- **deploy**: log every platform service to the host journal ([#1170](https://github.com/fromcode119/framework/pull/1170))

## [0.2.487] - 2026-11-03

### Fixed

- Sources keeps stale build output; admin and api log plugin-owned auth as errors ([#1168](https://github.com/fromcode119/framework/pull/1168))

## [0.2.486] - 2026-11-03

### Added

- **marketplace**: browse marketplace.fromcodeframework.com by default ([#1165](https://github.com/fromcode119/framework/pull/1165))

### Fixed

- **admin**: an imported slug survives on a new record ([#1167](https://github.com/fromcode119/framework/pull/1167))
- **frontend**: never invent an "Untitled" heading for a page with no title ([#1166](https://github.com/fromcode119/framework/pull/1166))

## [0.2.485] - 2026-11-03

### Fixed

- **core**: bind each site when a boot migration walks the sites ([#1164](https://github.com/fromcode119/framework/pull/1164))

## [0.2.484] - 2026-11-03

### Fixed

- **core**: migration 69 skips tables its role cannot update ([#1163](https://github.com/fromcode119/framework/pull/1163))

## [0.2.483] - 2026-11-03

### Fixed

- **deploy**: cap db and redis logs in the host journal ([#1162](https://github.com/fromcode119/framework/pull/1162))
- **api**: stop answering /api/v1 and rewrite stored v1 addresses ([#1160](https://github.com/fromcode119/framework/pull/1160))

## [0.2.482] - 2026-11-03

### Fixed

- **deploy**: keep app container logs across releases ([#1158](https://github.com/fromcode119/framework/pull/1158))
- **compose**: local db-secrets one-shot runs the CLI directly ([#1153](https://github.com/fromcode119/framework/pull/1153))

## [0.2.481] - 2026-11-03

### Fixed

- **api**: record when an MCP token was last used ([#1156](https://github.com/fromcode119/framework/pull/1156))
- **core**: stop leaking temp folders across api restarts ([#1155](https://github.com/fromcode119/framework/pull/1155))
- **core**: sandboxed plugins see the client content type; add context.auth.holdsPermission ([#1150](https://github.com/fromcode119/framework/pull/1150))

## [0.2.480] - 2026-11-03

### Added

- **settings**: per-site Site icon in Settings → General ([#1151](https://github.com/fromcode119/framework/pull/1151))

### Fixed

- **setup**: the documented local quick start reaches a working admin ([#1149](https://github.com/fromcode119/framework/pull/1149))

## [0.2.479] - 2026-11-02

### Fixed

- **updates**: offer a release only once its images are published ([#1147](https://github.com/fromcode119/framework/pull/1147))

## [0.2.478] - 2026-11-02

### Fixed

- **core**: a plugin update refreshes its collections' public content methods ([#1145](https://github.com/fromcode119/framework/pull/1145))

## [0.2.477] - 2026-11-02

### Added

- opt-in usage report; turn off Next.js telemetry ([#1143](https://github.com/fromcode119/framework/pull/1143))

## [0.2.476] - 2026-11-02

_No user-facing changes._

## [0.2.475] - 2026-11-02

### Fixed

- **admin**: say refused plugin settings in the console language ([#1139](https://github.com/fromcode119/framework/pull/1139))
- **admin**: say a required field in the console language ([#1138](https://github.com/fromcode119/framework/pull/1138))

## [0.2.474] - 2026-11-01

### Fixed

- **core**: a plugin held for approval stays held when its code is reached ([#1136](https://github.com/fromcode119/framework/pull/1136))

## [0.2.473] - 2026-11-01

### Fixed

- platform alerts reach the operator, and sites can send through the platform's mail ([#1134](https://github.com/fromcode119/framework/pull/1134))

## [0.2.472] - 2026-11-01

### Fixed

- **gateway**: restart a gateway that accepts connections but answers none ([#1132](https://github.com/fromcode119/framework/pull/1132))
- **deploy**: raise the gateway memory limit from 256M to 512M ([#1131](https://github.com/fromcode119/framework/pull/1131))

## [0.2.471] - 2026-10-31

_No user-facing changes._

## [0.2.470] - 2026-10-30

### Fixed

- **admin**: word the marketplace install toast in the console's language ([#1126](https://github.com/fromcode119/framework/pull/1126))

## [0.2.469] - 2026-10-30

### Fixed

- **integrations**: name an integration's plugin tab in the console's language ([#1125](https://github.com/fromcode119/framework/pull/1125))
- **plugins**: marketplace shows an installed plugin's name and description in the console's language ([#1124](https://github.com/fromcode119/framework/pull/1124))
- **plugins**: show install and update progress in the console's language ([#1122](https://github.com/fromcode119/framework/pull/1122))

## [0.2.468] - 2026-10-30

### Fixed

- **integrations**: word Settings → Integrations in the console's language ([#1120](https://github.com/fromcode119/framework/pull/1120))

## [0.2.467] - 2026-10-30

### Fixed

- **admin**: collection edit header matches the shared compact header ([#1118](https://github.com/fromcode119/framework/pull/1118))

## [0.2.466] - 2026-10-30

### Fixed

- **admin**: plugin page header and tab bands match the settings pages ([#1116](https://github.com/fromcode119/framework/pull/1116))

## [0.2.465] - 2026-10-30

### Fixed

- **deploy**: give Postgres a 1G memory cap in the full stack ([#1114](https://github.com/fromcode119/framework/pull/1114))

## [0.2.464] - 2026-10-30

### Fixed

- **admin**: attach the Integrations tabs to the page header ([#1112](https://github.com/fromcode119/framework/pull/1112))
- **admin**: give Integrations the settings pages' compact header ([#1111](https://github.com/fromcode119/framework/pull/1111))

## [0.2.463] - 2026-10-30

### Added

- **settings**: environment and search indexing for a single-site deployment ([#1109](https://github.com/fromcode119/framework/pull/1109))

## [0.2.462] - 2026-10-30

### Added

- **admin**: redesign the Integrations page ([#1107](https://github.com/fromcode119/framework/pull/1107))

## [0.2.461] - 2026-10-29

### Fixed

- **core**: compress plugin JSON answers through the host proxy ([#1105](https://github.com/fromcode119/framework/pull/1105))

## [0.2.460] - 2026-10-28

### Fixed

- **admin**: list cells name a related record by its collection's useAsTitle ([#1103](https://github.com/fromcode119/framework/pull/1103))
- **arch-guard**: let a React Native package an extension publishes use hooks ([#1102](https://github.com/fromcode119/framework/pull/1102))

## [0.2.459] - 2026-10-28

### Fixed

- **updater**: update installs whose .env names no VERSION ([#1100](https://github.com/fromcode119/framework/pull/1100))

## [0.2.458] - 2026-10-27

### Fixed

- **admin**: retry a failed page navigation once in the service worker; page bleed per axis ([#1098](https://github.com/fromcode119/framework/pull/1098))

## [0.2.457] - 2026-10-27

### Fixed

- **gateway**: mount the platform console on the frontend host when admin and frontend share it ([#1096](https://github.com/fromcode119/framework/pull/1096))

## [0.2.456] - 2026-10-27

### Fixed

- **database**: grant the runtime role only on objects this role owns ([#1094](https://github.com/fromcode119/framework/pull/1094))
- **sdk**: stop reporting the detached boot peer registration as failed ([#1092](https://github.com/fromcode119/framework/pull/1092))

## [0.2.455] - 2026-10-27

### Fixed

- **core**: a plugin's first install records its migrations instead of running them ([#1091](https://github.com/fromcode119/framework/pull/1091))

## [0.2.454] - 2026-10-27

### Fixed

- **core**: a page on the contract route outranks pages on its aliases ([#1086](https://github.com/fromcode119/framework/pull/1086))
- **scheduler**: stop tasks a plugin no longer registers, and run a task in the current process ([#1087](https://github.com/fromcode119/framework/pull/1087))

## [0.2.453] - 2026-10-27

### Added

- **core**: media pickers filter by file type, storefront 404s reach a log, collections declare public content ([#1084](https://github.com/fromcode119/framework/pull/1084))

## [0.2.452] - 2026-10-27

### Fixed

- **admin**: the edit header's status names the value the form will save ([#1082](https://github.com/fromcode119/framework/pull/1082))
- **admin**: an untouched new record's save bar says New entry, not Unsaved changes ([#1081](https://github.com/fromcode119/framework/pull/1081))

## [0.2.451] - 2026-10-27

### Added

- **people**: person fields ([#1079](https://github.com/fromcode119/framework/pull/1079))

## [0.2.450] - 2026-10-27

### Fixed

- **core**: a plugin update replaces the fields it extended other collections with ([#1077](https://github.com/fromcode119/framework/pull/1077))

## [0.2.449] - 2026-10-27

### Added

- **admin**: media picker for text image fields; replay collections.extend on api takeover ([#1075](https://github.com/fromcode119/framework/pull/1075))

## [0.2.448] - 2026-10-26

### Fixed

- **frontend**: boot the runtime at once when a surface is waiting on it ([#1073](https://github.com/fromcode119/framework/pull/1073))

## [0.2.447] - 2026-10-26

### Added

- **core**: sign-in links that never expire ([#1071](https://github.com/fromcode119/framework/pull/1071))

## [0.2.446] - 2026-10-25

### Fixed

- **platform**: finish a connection on a site served at a console path ([#1069](https://github.com/fromcode119/framework/pull/1069))

## [0.2.445] - 2026-10-24

### Fixed

- **settings**: say how the Admin URL and a site's Console path relate ([#1067](https://github.com/fromcode119/framework/pull/1067))

## [0.2.444] - 2026-10-24

### Fixed

- **admin**: name and icon a site's console from its appearance on the server ([#1065](https://github.com/fromcode119/framework/pull/1065))

## [0.2.443] - 2026-10-24

### Fixed

- **admin**: a mounted console links only its own web app manifest ([#1063](https://github.com/fromcode119/framework/pull/1063))

## [0.2.442] - 2026-10-24

### Fixed

- **console**: a site console's login wears the site's appearance ([#1061](https://github.com/fromcode119/framework/pull/1061))

## [0.2.441] - 2026-10-24

### Added

- **console**: serve a site's console at its own path ([#1059](https://github.com/fromcode119/framework/pull/1059))

## [0.2.440] - 2026-10-24

### Fixed

- **admin**: load a site's appearance for every member ([#1057](https://github.com/fromcode119/framework/pull/1057))

## [0.2.439] - 2026-10-23

### Fixed

- **admin**: send held-plugin approval to Platform scope from inside a site ([#1051](https://github.com/fromcode119/framework/pull/1051))
- **security**: salt and stretch transfer passphrases with scrypt ([#1055](https://github.com/fromcode119/framework/pull/1055))
- **themes**: upgrade a theme Sources staged as a package directory ([#1054](https://github.com/fromcode119/framework/pull/1054))

## [0.2.438] - 2026-10-23

### Added

- **admin**: group lists into sections and reorder records by dragging ([#1052](https://github.com/fromcode119/framework/pull/1052))

### Fixed

- **admin**: give plugin settings fields their siblings ([#1050](https://github.com/fromcode119/framework/pull/1050))

## [0.2.437] - 2026-10-23

### Fixed

- **plugins**: load an installed release over a plugin in error ([#1047](https://github.com/fromcode119/framework/pull/1047))

## [0.2.436] - 2026-10-23

### Added

- **auth**: merge a guest app account into the existing account it is saved to ([#1045](https://github.com/fromcode119/framework/pull/1045))

## [0.2.435] - 2026-10-22

### Added

- **sources**: set how often Sources checks for new commits in Settings ([#1043](https://github.com/fromcode119/framework/pull/1043))

## [0.2.434] - 2026-10-22

### Added

- **media**: private plugin files — ingest visibility, context.media.remove, document content checks ([#1041](https://github.com/fromcode119/framework/pull/1041))

## [0.2.433] - 2026-10-22

### Fixed

- **react-class-components**: drop a @state write that lands after unmount ([#1039](https://github.com/fromcode119/framework/pull/1039))

## [0.2.432] - 2026-10-22

### Added

- **auth**: start in apps without an account, add one later ([#991](https://github.com/fromcode119/framework/pull/991))

## [0.2.431] - 2026-10-22

### Fixed

- **core**: create declared collection indexes; undeclared collection reads are admin-only by default ([#1035](https://github.com/fromcode119/framework/pull/1035))
- **frontend**: redirect the home document's own slug to / ([#1036](https://github.com/fromcode119/framework/pull/1036))
- **frontend**: key a cached storefront document by its origin, not its host ([#1034](https://github.com/fromcode119/framework/pull/1034))

## [0.2.430] - 2026-10-21

### Fixed

- **core**: recognise the console on a host of its own ([#1032](https://github.com/fromcode119/framework/pull/1032))

### Performance

- **frontend**: drop the theme-entry modulepreload from the islands head ([#1033](https://github.com/fromcode119/framework/pull/1033))
- **frontend**: boot the storefront runtime on visitor intent ([#1030](https://github.com/fromcode119/framework/pull/1030))

## [0.2.429] - 2026-10-21

### Performance

- **frontend**: inline only the translation namespaces the server render read ([#1026](https://github.com/fromcode119/framework/pull/1026))

## [0.2.428] - 2026-10-21

### Fixed

- **tenancy**: a platform admin cannot select a site that does not exist ([#1027](https://github.com/fromcode119/framework/pull/1027))

## [0.2.427] - 2026-10-21

### Fixed

- **auth**: an expired sign-in link opens its own page, and the login form says why a link failed ([#1024](https://github.com/fromcode119/framework/pull/1024))

## [0.2.426] - 2026-10-20

### Fixed

- **react**: keep SystemConstants on the plugin SDK ([#1022](https://github.com/fromcode119/framework/pull/1022))

## [0.2.425] - 2026-10-20

### Fixed

- **platform**: bind connect tickets to the operator and make them single-use ([#1019](https://github.com/fromcode119/framework/pull/1019))
- **core**: keep a plugin update's field order ([#1020](https://github.com/fromcode119/framework/pull/1020))

## [0.2.424] - 2026-10-20

### Fixed

- **core**: mask query values and userinfo in audited resources ([#1017](https://github.com/fromcode119/framework/pull/1017))
- **core**: keep the plan's own reason on default-page entries ([#1015](https://github.com/fromcode119/framework/pull/1015))

### Performance

- **frontend**: drop unused core constants from the storefront runtime ([#1016](https://github.com/fromcode119/framework/pull/1016))

## [0.2.423] - 2026-10-20

### Fixed

- **security**: close audit findings from 2026-10-20 ([#1013](https://github.com/fromcode119/framework/pull/1013))

## [0.2.422] - 2026-10-20

### Added

- **gateway**: serve the api at the root of a host that is the api ([#1011](https://github.com/fromcode119/framework/pull/1011))

## [0.2.421] - 2026-10-20

### Fixed

- **admin**: a saved plugin secret keeps its field's description ([#1009](https://github.com/fromcode119/framework/pull/1009))

## [0.2.420] - 2026-10-20

### Added

- **core**: context.tenants.baseUrls() also gives the console's address ([#1007](https://github.com/fromcode119/framework/pull/1007))

## [0.2.419] - 2026-10-20

### Fixed

- **plugins**: a hot update puts the new manifest in force before the new process registers ([#1005](https://github.com/fromcode119/framework/pull/1005))

## [0.2.418] - 2026-10-19

### Added

- **plugins**: platform parts — one shared integration, claimed per site ([#1003](https://github.com/fromcode119/framework/pull/1003))

## [0.2.417] - 2026-10-19

### Added

- **core**: a plugin may name a setting holding the storefront hosts a site allows ([#1001](https://github.com/fromcode119/framework/pull/1001))

## [0.2.416] - 2026-10-19

### Added

- **sdk**: render location for plugins; storefront session marker on every host ([#999](https://github.com/fromcode119/framework/pull/999))

## [0.2.415] - 2026-10-18

### Fixed

- **monitoring**: watch a site with no theme through its api health ([#997](https://github.com/fromcode119/framework/pull/997))

## [0.2.414] - 2026-10-18

### Added

- **auth**: sign-in links for plugin-created accounts ([#992](https://github.com/fromcode119/framework/pull/992))

### Fixed

- **theme**: build, ship and load theme page-contract overrides ([#995](https://github.com/fromcode119/framework/pull/995))

## [0.2.413] - 2026-10-18

### Added

- **api**: a theme or plugin file at a legacy /api/v1 address answers 301 ([#993](https://github.com/fromcode119/framework/pull/993))

## [0.2.412] - 2026-10-17

### Added

- **api**: log who still calls the api at a legacy /api/v1 path ([#989](https://github.com/fromcode119/framework/pull/989))

## [0.2.411] - 2026-10-17

### Added

- **themes**: {api} token in an LCP url template; guard stylesheets and manifests ([#986](https://github.com/fromcode119/framework/pull/986))

## [0.2.410] - 2026-10-17

### Added

- **api**: serve the api at /api with no version segment ([#984](https://github.com/fromcode119/framework/pull/984))

## [0.2.409] - 2026-10-17

### Added

- **api**: serve every versioned route at the bare /api path too ([#978](https://github.com/fromcode119/framework/pull/978))

### Fixed

- **arch-guard**: plugin-backend-types checks only plugins in an extension scope ([#982](https://github.com/fromcode119/framework/pull/982))
- **auth**: every client answers to a sign-up switch the site owns ([#980](https://github.com/fromcode119/framework/pull/980))

## [0.2.408] - 2026-10-17

### Fixed

- **database**: honour the row-protection override only for the table owner ([#977](https://github.com/fromcode119/framework/pull/977))

## [0.2.407] - 2026-10-17

### Fixed

- **core**: the API response cache keeps an answer plain and replays gzip only with its encoding ([#975](https://github.com/fromcode119/framework/pull/975))

## [0.2.406] - 2026-10-16

### Added

- **database**: a collection can keep its rows as written, enforced by the database ([#973](https://github.com/fromcode119/framework/pull/973))

## [0.2.405] - 2026-10-16

### Fixed

- **frontend**: email confirmation and password reset links open on sites without website sign-in ([#970](https://github.com/fromcode119/framework/pull/970))

## [0.2.404] - 2026-10-15

### Fixed

- **core**: sorting a site's plugins no longer warns about dependencies it does not enable ([#967](https://github.com/fromcode119/framework/pull/967))

## [0.2.403] - 2026-10-15

### Added

- **core**: a placeholder secret in instantiateWithConfig means the named entry's stored secret ([#965](https://github.com/fromcode119/framework/pull/965))

## [0.2.402] - 2026-10-15

### Fixed

- **api**: a stored document kept by another release is not prepared, never filtered out ([#963](https://github.com/fromcode119/framework/pull/963))

## [0.2.401] - 2026-10-15

### Added

- **frontend**: a plugin's default page design renders on the server ([#961](https://github.com/fromcode119/framework/pull/961))

### Fixed

- **core**: a downloaded package is read as a zip or a tarball by its own bytes ([#960](https://github.com/fromcode119/framework/pull/960))

## [0.2.400] - 2026-10-15

### Fixed

- **frontend**: forward a record's numeric head fields, so a picked share image reaches og:image ([#958](https://github.com/fromcode119/framework/pull/958))

## [0.2.399] - 2026-10-15

### Added

- **gateway**: HTTP/2 for every visitor that offers it ([#956](https://github.com/fromcode119/framework/pull/956))

## [0.2.398] - 2026-10-15

### Fixed

- **plugins**: a data folder that cannot be moved never fails a hand-over ([#954](https://github.com/fromcode119/framework/pull/954))
- **react**: the theme runtime is on the runtime bridge ([#953](https://github.com/fromcode119/framework/pull/953))

## [0.2.397] - 2026-10-14

### Fixed

- **sources**: find a renamed plugin's built package under its manifest slug ([#951](https://github.com/fromcode119/framework/pull/951))

## [0.2.396] - 2026-10-14

### Added

- **core**: a theme can declare the platform features it needs, and a platform without them refuses it ([#948](https://github.com/fromcode119/framework/pull/948))
- themes share one runtime from the SDK; the assistant's theme scaffold builds before it activates ([#947](https://github.com/fromcode119/framework/pull/947))
- **cli**: `theme create` scaffolds a theme that builds and renders today ([#946](https://github.com/fromcode119/framework/pull/946))

### Fixed

- **sources**: install a build by the slug its manifest declares ([#949](https://github.com/fromcode119/framework/pull/949))

## [0.2.395] - 2026-10-14

### Added

- **plugins**: a renamed plugin hands its data to its successor (replacedBy) ([#944](https://github.com/fromcode119/framework/pull/944))

### Fixed

- **admin**: the audit trail card sets nothing once it has unmounted ([#943](https://github.com/fromcode119/framework/pull/943))

## [0.2.394] - 2026-10-14

### Fixed

- **core**: running a theme's seeds refreshes the site's cached pages ([#941](https://github.com/fromcode119/framework/pull/941))

## [0.2.393] - 2026-10-14

### Added

- Docker installs update themselves ([#937](https://github.com/fromcode119/framework/pull/937))

### Fixed

- **cli**: deploy-CLI targets keep their updater off; harden the .env rewrite ([#939](https://github.com/fromcode119/framework/pull/939))
- **frontend**: a site with no head-data provider gets no invented site name ([#936](https://github.com/fromcode119/framework/pull/936))

## [0.2.392] - 2026-10-14

### Fixed

- **admin**: a one-site install opens inside its site ([#934](https://github.com/fromcode119/framework/pull/934))
- **core**: the update screen shows what each pending release changed ([#932](https://github.com/fromcode119/framework/pull/932))
- **admin**: the update screen tells a local Docker install how to update ([#931](https://github.com/fromcode119/framework/pull/931))

### Reverted

- the update screen no longer tells people to run docker compose by hand ([#933](https://github.com/fromcode119/framework/pull/933))

## [0.2.391] - 2026-10-14

### Fixed

- **admin**: the plugin switch shows the platform's state at platform scope ([#929](https://github.com/fromcode119/framework/pull/929))

## [0.2.390] - 2026-10-14

### Fixed

- **monitoring**: confirm a site is down before alerting; name who is in a full database pool ([#927](https://github.com/fromcode119/framework/pull/927))

## [0.2.389] - 2026-10-13

### Fixed

- **core**: a plugin built on this installation installs from the console with no marketplace set ([#925](https://github.com/fromcode119/framework/pull/925))

## [0.2.388] - 2026-10-13

### Fixed

- **core**: the plugin catalogue offers only plugins this installation built ([#923](https://github.com/fromcode119/framework/pull/923))

## [0.2.387] - 2026-10-13

### Added

- **marketplace-client**: a marketplace address can carry a key; requests send it as a header ([#920](https://github.com/fromcode119/framework/pull/920))

### Fixed

- **admin**: a plugin named like an admin page under /plugins can open its own page ([#921](https://github.com/fromcode119/framework/pull/921))

## [0.2.386] - 2026-10-13

### Fixed

- **api**: a localized value written only outside the reader's languages still reads ([#918](https://github.com/fromcode119/framework/pull/918))

## [0.2.385] - 2026-10-13

### Added

- **admin**: media service can upload a file for a console page ([#916](https://github.com/fromcode119/framework/pull/916))
- **admin**: sections that start collapsed; colour swatch paints any CSS colour ([#915](https://github.com/fromcode119/framework/pull/915))

## [0.2.384] - 2026-10-13

### Fixed

- **admin**: Sources sits on the admin surface; header fits a phone ([#913](https://github.com/fromcode119/framework/pull/913))

## [0.2.383] - 2026-10-12

### Added

- **admin**: Sources as one searchable table; shared list toolbar ([#907](https://github.com/fromcode119/framework/pull/907))

## [0.2.382] - 2026-10-12

### Fixed

- **core**: an isolated plugin sees the visitor's address as req.ip ([#910](https://github.com/fromcode119/framework/pull/910))

## [0.2.381] - 2026-10-12

### Fixed

- **core**: a hot update adds a field's column before the field is used ([#908](https://github.com/fromcode119/framework/pull/908))

## [0.2.380] - 2026-10-12

### Fixed

- **api**: the console serves a site's uploads from the site its session is in ([#905](https://github.com/fromcode119/framework/pull/905))

## [0.2.379] - 2026-10-12

### Fixed

- **preview**: the admin's Preview of a draft opens the draft on the site's own host ([#903](https://github.com/fromcode119/framework/pull/903))

## [0.2.378] - 2026-10-12

### Added

- **admin**: tables turn into cards on narrow screens, like the collection lists ([#901](https://github.com/fromcode119/framework/pull/901))

## [0.2.377] - 2026-10-12

### Fixed

- **admin**: the Security page's header tabs show which one is selected ([#898](https://github.com/fromcode119/framework/pull/898))

## [0.2.376] - 2026-10-12

### Added

- **auth**: native app sign-in with Apple and Google, password-less account deletion, app push ([#892](https://github.com/fromcode119/framework/pull/892))

### Fixed

- **sources**: keep only the newest builds of each extension ([#889](https://github.com/fromcode119/framework/pull/889))
- **admin**: a read-only relationship field is locked like every other read-only field ([#895](https://github.com/fromcode119/framework/pull/895))
- **plugins**: a boot-time dependency install leaves the stamped package.json as it was ([#893](https://github.com/fromcode119/framework/pull/893))
- **edge**: report refused visitors to the relay over TLS ([#894](https://github.com/fromcode119/framework/pull/894))

## [0.2.375] - 2026-10-11

### Fixed

- **admin**: security settings use list and country controls; the overview says what is in effect ([#890](https://github.com/fromcode119/framework/pull/890))

## [0.2.374] - 2026-10-11

### Added

- **edge**: a CrowdSec agent that turns refused visitors into relay bans ([#886](https://github.com/fromcode119/framework/pull/886))
- **hooks**: entity-named lifecycle hooks; afterDelete carries the deleted record ([#880](https://github.com/fromcode119/framework/pull/880))

## [0.2.373] - 2026-10-11

### Added

- **gateway**: one structured log line per refused visitor ([#885](https://github.com/fromcode119/framework/pull/885))
- **gateway**: country and address rules per site ([#884](https://github.com/fromcode119/framework/pull/884))
- **gateway**: block attack patterns, for every site ([#883](https://github.com/fromcode119/framework/pull/883))

### Fixed

- **security**: account actions follow the site's account scope; tighter plugin surfaces ([#882](https://github.com/fromcode119/framework/pull/882))

## [0.2.372] - 2026-10-11

### Added

- **gateway**: requests per visitor per minute, for every site ([#879](https://github.com/fromcode119/framework/pull/879))
- **edge**: the relay's protection, in the repo ([#878](https://github.com/fromcode119/framework/pull/878))

### Fixed

- **edge**: the web app manifest is never checked by default ([#876](https://github.com/fromcode119/framework/pull/876))

## [0.2.371] - 2026-10-11

### Fixed

- **core**: deleting a site also removes the accounts that were only its ([#874](https://github.com/fromcode119/framework/pull/874))

## [0.2.370] - 2026-10-11

### Fixed

- **database**: a session lock never goes back to the pool still held; its test orders by the lock ([#872](https://github.com/fromcode119/framework/pull/872))

## [0.2.369] - 2026-10-11

### Fixed

- **edge**: under attack is inherited, so the platform console can switch it ([#871](https://github.com/fromcode119/framework/pull/871))

## [0.2.368] - 2026-10-11

### Added

- **gateway**: under attack mode — a browser check served by the gateway ([#869](https://github.com/fromcode119/framework/pull/869))

## [0.2.367] - 2026-10-11

### Fixed

- **certificates**: choosing Automatic orders a certificate now ([#867](https://github.com/fromcode119/framework/pull/867))
- **edge**: relay docs say traffic fails until it is trusted; relay memory 384m ([#865](https://github.com/fromcode119/framework/pull/865))

## [0.2.366] - 2026-10-11

### Added

- **core**: let a plugin set a stored file's description ([#864](https://github.com/fromcode119/framework/pull/864))

## [0.2.365] - 2026-10-10

### Added

- **gateway**: trusted relays — a relay in front of the platform, declared in the admin ([#862](https://github.com/fromcode119/framework/pull/862))

## [0.2.364] - 2026-10-10

### Added

- **admin**: faster list actions — a status in one tap, plugin row actions on cards ([#860](https://github.com/fromcode119/framework/pull/860))

## [0.2.363] - 2026-10-10

### Fixed

- **admin**: quick edit shows a record's real totals, each field once, and a phone keeps its screen ([#858](https://github.com/fromcode119/framework/pull/858))

## [0.2.362] - 2026-10-10

### Added

- **admin**: list values say what they are — labelled on cards, and a plugin can draw them (admin.cell) ([#855](https://github.com/fromcode119/framework/pull/855))
- **admin**: edit pages on a phone — no empty side column, one header row, a save bar only when there is something to save ([#856](https://github.com/fromcode119/framework/pull/856))

## [0.2.361] - 2026-10-10

### Fixed

- **admin**: a row's actions appear once, not as icons and again in the ⋯ menu ([#853](https://github.com/fromcode119/framework/pull/853))

## [0.2.360] - 2026-10-10

### Added

- **admin**: edit pages look like a shop admin: card titles, settings as switch rows, a sidebar that stays in view, touch-sized controls ([#851](https://github.com/fromcode119/framework/pull/851))

### Fixed

- **core**: a plugin release's collection admin settings apply without an api restart ([#850](https://github.com/fromcode119/framework/pull/850))

## [0.2.359] - 2026-10-09

### Added

- **admin**: collection lists read on a phone, edit in place, and keep their actions in view ([#847](https://github.com/fromcode119/framework/pull/847))

### Fixed

- **ci**: pull the test services from the Docker Hub mirror ([#849](https://github.com/fromcode119/framework/pull/849))

## [0.2.358] - 2026-10-09

### Fixed

- **admin**: edit pages fit the width they have, the section rail names its sections, an empty colour reads as not set ([#845](https://github.com/fromcode119/framework/pull/845))

## [0.2.357] - 2026-10-09

### Fixed

- **admin**: a list keeps its sort and its page; plugin screens can link to the site ([#843](https://github.com/fromcode119/framework/pull/843))

## [0.2.356] - 2026-10-09

### Fixed

- **admin**: decimals in number fields, status badge tones, an explained empty language menu, value lists as chips ([#841](https://github.com/fromcode119/framework/pull/841))

## [0.2.355] - 2026-10-08

### Added

- a plugin screen can download a file its api hands out, as the console's own requests are sent ([#839](https://github.com/fromcode119/framework/pull/839))
- a Jobs page shows what runs on its own, and every run is recorded ([#837](https://github.com/fromcode119/framework/pull/837))
- **core**: a plugin can read the bytes of one of its site's media files ([#836](https://github.com/fromcode119/framework/pull/836))

### Fixed

- **core**: a plugin's grouped count names its groups as plugin code does ([#838](https://github.com/fromcode119/framework/pull/838))

## [0.2.354] - 2026-10-08

### Fixed

- **api**: a stored image takes the extension of what it is ([#834](https://github.com/fromcode119/framework/pull/834))

## [0.2.353] - 2026-10-08

### Added

- **admin**: a media field shows its image in a collection list ([#831](https://github.com/fromcode119/framework/pull/831))

### Fixed

- **plugins**: a held plugin's changes name only what changed, not the network grant it still asks for ([#830](https://github.com/fromcode119/framework/pull/830))
- **database**: a checkbox field is a boolean column, and existing text ones are converted ([#829](https://github.com/fromcode119/framework/pull/829))

## [0.2.352] - 2026-10-08

### Added

- **core**: isolated plugins can store credentials encrypted, each readable only by the plugin that stored it ([#826](https://github.com/fromcode119/framework/pull/826))
- **api**: a read route can order by several fields, decline a request by header, and accept only a limit it reads the plugin's way ([#827](https://github.com/fromcode119/framework/pull/827))

### Fixed

- **database**: an update filtered on an empty column matches it ([#828](https://github.com/fromcode119/framework/pull/828))
- **extension-builder**: reinstall when a package's dependencies change ([#823](https://github.com/fromcode119/framework/pull/823))

### Performance

- **api**: a list read that comes back short states its total without counting ([#825](https://github.com/fromcode119/framework/pull/825))

## [0.2.351] - 2026-10-08

### Fixed

- **admin**: a plugin's pages filed under System appear in the menu ([#820](https://github.com/fromcode119/framework/pull/820))
- **core**: an isolated plugin's fetch keeps every cookie a response sets ([#817](https://github.com/fromcode119/framework/pull/817))

## [0.2.350] - 2026-10-08

### Added

- **arch-guard**: plugin-backend-types typechecks every plugin's backend ([#816](https://github.com/fromcode119/framework/pull/816))

### Fixed

- **admin**: a workspace opened as its own console always has a way back ([#818](https://github.com/fromcode119/framework/pull/818))

## [0.2.349] - 2026-10-08

### Added

- **core**: kernel primitives for importing sites from other platforms ([#811](https://github.com/fromcode119/framework/pull/811))

### Fixed

- **core**: a site's scheduled plugin task reads in the site's own language ([#812](https://github.com/fromcode119/framework/pull/812))
- **core**: harden the plugin context surface ([#813](https://github.com/fromcode119/framework/pull/813))
- **ci**: the AI-attribution check refuses emphasis-style footers, session links, AI-tool branch names and more tools ([#809](https://github.com/fromcode119/framework/pull/809))

### Changed

- Run the CLI tests through the shared vitest config ([#810](https://github.com/fromcode119/framework/pull/810))

## [0.2.348] - 2026-10-07

### Fixed

- **emails**: style the new-login, email-change and verify-fallback emails ([#806](https://github.com/fromcode119/framework/pull/806))

## [0.2.347] - 2026-10-06

### Added

- **api**: a read route can answer a lookup by a list of keys, and narrow records not yet prepared by their own columns ([#804](https://github.com/fromcode119/framework/pull/804))

## [0.2.346] - 2026-10-06

### Added

- **core**: operator emails show details as a table, with a centred header ([#802](https://github.com/fromcode119/framework/pull/802))

## [0.2.345] - 2026-10-06

### Fixed

- **core**: operator email heading no longer repeats the platform name or a tag ([#800](https://github.com/fromcode119/framework/pull/800))

## [0.2.344] - 2026-10-06

### Added

- **core**: one default frame for the platform's own operator emails ([#796](https://github.com/fromcode119/framework/pull/796))

## [0.2.343] - 2026-10-06

### Added

- **api**: a read route's per-language document also answers lists, and can be keyed by a variant such as a currency ([#795](https://github.com/fromcode119/framework/pull/795))

## [0.2.342] - 2026-10-06

### Fixed

- **cli**: theme build, dev and list look for themes in THEMES_DIR ([#793](https://github.com/fromcode119/framework/pull/793))

## [0.2.341] - 2026-10-06

_No user-facing changes._

## [0.2.340] - 2026-10-06

### Added

- **core**: a plugin can create a starting integration entry only when it is missing ([#788](https://github.com/fromcode119/framework/pull/788))

### Fixed

- **admin**: version history says 'changed' when both sides print the same ([#787](https://github.com/fromcode119/framework/pull/787))

## [0.2.339] - 2026-10-06

### Added

- **admin**: version history says what each version changed ([#783](https://github.com/fromcode119/framework/pull/783))

## [0.2.338] - 2026-10-06

### Fixed

- **api**: a new site always ends with its theme's seeded pages ([#781](https://github.com/fromcode119/framework/pull/781))

## [0.2.337] - 2026-10-06

### Added

- **admin**: pick any year in the date picker from a year grid ([#780](https://github.com/fromcode119/framework/pull/780))

## [0.2.336] - 2026-10-06

### Performance

- **core**: saving a record no longer reads every version of every record to number the next one ([#778](https://github.com/fromcode119/framework/pull/778))

## [0.2.335] - 2026-10-06

### Fixed

- **api**: a plugin route requested directly is not indexable ([#776](https://github.com/fromcode119/framework/pull/776))

## [0.2.334] - 2026-10-06

### Added

- **core**: a plugin can ask which language the current request reads in ([#772](https://github.com/fromcode119/framework/pull/772))
- **api**: a read route can answer one record from a stored document, in the request's language, and keep an anonymous answer like a plugin route does ([#770](https://github.com/fromcode119/framework/pull/770))

### Fixed

- **core**: storing a value a plugin derives no longer throws away every kept answer of the site ([#771](https://github.com/fromcode119/framework/pull/771))

## [0.2.333] - 2026-10-06

### Fixed

- **core**: the schema review re-checks each column against what is registered now ([#773](https://github.com/fromcode119/framework/pull/773))

## [0.2.332] - 2026-10-06

### Added

- **admin**: review and drop undeclared database columns (Settings → Infrastructure) ([#768](https://github.com/fromcode119/framework/pull/768))

## [0.2.331] - 2026-10-05

### Added

- **arch-guard**: fail a plugin whose migrations can never run ([#748](https://github.com/fromcode119/framework/pull/748))

### Fixed

- **monitoring**: a private site's 503 is an answer, not an api failure ([#764](https://github.com/fromcode119/framework/pull/764))

## [0.2.330] - 2026-10-05

### Fixed

- **admin**: the plugin approval, definition and notifications screens ([#763](https://github.com/fromcode119/framework/pull/763))
- **core**: tell admins about held plugins when the set changes, not on every boot ([#765](https://github.com/fromcode119/framework/pull/765))

## [0.2.329] - 2026-10-05

### Added

- **api**: read routes can filter by a minimum, a maximum and a switch; records that are not fresh are always candidates ([#761](https://github.com/fromcode119/framework/pull/761))

### Fixed

- **api**: a read route no longer serves a stored document past the moment it stopped being exact ([#760](https://github.com/fromcode119/framework/pull/760))
- **sources**: turning an install switch on offers the build already waiting ([#758](https://github.com/fromcode119/framework/pull/758))

### Performance

- **core**: a client address's edge provider is matched once, not on every pass of a request ([#753](https://github.com/fromcode119/framework/pull/753))
- **core**: a peer's method names are read once, not looked up name by name on every request ([#759](https://github.com/fromcode119/framework/pull/759))

## [0.2.328] - 2026-10-05

### Added

- **sources**: publish each build to a site; fix dropdowns opening behind dialogs ([#755](https://github.com/fromcode119/framework/pull/755))

### Fixed

- **admin**: dropdown lists open above dialogs ([#756](https://github.com/fromcode119/framework/pull/756))
- **marketplace**: verify downloads, name no default host, give plugins media URLs and digests ([#751](https://github.com/fromcode119/framework/pull/751))
- **core**: an isolated plugin's fetch keeps its timeout signal in the plugin ([#752](https://github.com/fromcode119/framework/pull/752))
- **core**: a plugin held for approval does not run onInit when its process is replaced ([#754](https://github.com/fromcode119/framework/pull/754))
- **core**: plugin updates — table ownership by prefix, failed migrations restore files, retired collections are forgotten ([#746](https://github.com/fromcode119/framework/pull/746))
- **sources**: answer Sources hooks at platform scope only ([#750](https://github.com/fromcode119/framework/pull/750))

## [0.2.327] - 2026-10-04

### Added

- **frontend**: a plugin may add per-site security headers to a site's pages ([#745](https://github.com/fromcode119/framework/pull/745))

### Fixed

- **admin**: don't claim a plugin creates no tables before its collections are known ([#747](https://github.com/fromcode119/framework/pull/747))

## [0.2.326] - 2026-10-04

### Fixed

- **core**: a plugin updated in place takes its new access rules and hooks ([#743](https://github.com/fromcode119/framework/pull/743))
- extension vendor is checked for themes and appearances, and shown in the console ([#739](https://github.com/fromcode119/framework/pull/739))
- **admin**: plugin and theme pages use the full content width ([#741](https://github.com/fromcode119/framework/pull/741))

## [0.2.325] - 2026-10-04

### Performance

- **api**: stop redoing per-request work whose answer does not change ([#738](https://github.com/fromcode119/framework/pull/738))
- **api**: a collection may declare its access as a constant ([#736](https://github.com/fromcode119/framework/pull/736))
- **api**: derived fields are read only on request; read routes keep their index order ([#733](https://github.com/fromcode119/framework/pull/733))

## [0.2.324] - 2026-10-04

### Added

- **admin**: plugin and theme pages hold everything in one card ([#732](https://github.com/fromcode119/framework/pull/732))
- **frontend**: serve plugin-declared files under /.well-known/ ([#735](https://github.com/fromcode119/framework/pull/735))

## [0.2.323] - 2026-10-04

### Added

- **core**: context.entityFacts — facts one plugin holds about another's records ([#727](https://github.com/fromcode119/framework/pull/727))

### Fixed

- **admin**: record fields open on the site's language; field text in the console's language ([#725](https://github.com/fromcode119/framework/pull/725))
- **api**: Rebuild pages no longer replays the theme seed over a running site ([#730](https://github.com/fromcode119/framework/pull/730))
- **core**: enabling a plugin syncs the collections it extended ([#729](https://github.com/fromcode119/framework/pull/729))

## [0.2.322] - 2026-10-04

### Fixed

- **api**: a read route answers only once every record it could list is prepared ([#728](https://github.com/fromcode119/framework/pull/728))

## [0.2.321] - 2026-10-04

### Added

- **core**: plugins can read two-step status and end the session behind a token ([#721](https://github.com/fromcode119/framework/pull/721))
- **api**: plugin read routes — answer a declared plugin list from its collection ([#722](https://github.com/fromcode119/framework/pull/722))

### Fixed

- **core**: theme and appearance installs swap their directory in whole ([#719](https://github.com/fromcode119/framework/pull/719))

## [0.2.320] - 2026-10-03

### Fixed

- **frontend**: page-scoped prefetches name the site, so they are served ([#718](https://github.com/fromcode119/framework/pull/718))

## [0.2.319] - 2026-10-03

### Fixed

- **dashboard**: email delivery reads the provider the mailer resolves ([#715](https://github.com/fromcode119/framework/pull/715))

## [0.2.318] - 2026-10-03

### Fixed

- **frontend**: retire a site's old render world before trimming to the cap ([#714](https://github.com/fromcode119/framework/pull/714))
- **core**: a plugin update swaps its directory in whole ([#713](https://github.com/fromcode119/framework/pull/713))
- **admin**: Bulgarian console text uses standard Cyrillic letterforms ([#711](https://github.com/fromcode119/framework/pull/711))

### Performance

- datasource prefetch asks for cards and the block's filters; media hydrates in one lookup ([#710](https://github.com/fromcode119/framework/pull/710))

## [0.2.317] - 2026-10-03

### Fixed

- **frontend**: retire the render world a site leaves after an update ([#708](https://github.com/fromcode119/framework/pull/708))

## [0.2.316] - 2026-10-03

### Fixed

- **plugins**: an approval to reach any host covers a plugin that narrows to named hosts ([#706](https://github.com/fromcode119/framework/pull/706))

## [0.2.315] - 2026-10-03

### Added

- **plugins**: approving a plugin means seeing what it can do, and it runs with only that ([#703](https://github.com/fromcode119/framework/pull/703))

## [0.2.314] - 2026-10-03

### Added

- **api**: a collection read rule can compare, not only match ([#701](https://github.com/fromcode119/framework/pull/701))

## [0.2.313] - 2026-10-03

### Fixed

- **plugins**: the upload dialogs say what an install would replace ([#694](https://github.com/fromcode119/framework/pull/694))
- **themes**: a theme's runtime modules never reach the console and never replace the platform's ([#699](https://github.com/fromcode119/framework/pull/699))

## [0.2.312] - 2026-10-03

### Fixed

- **core**: a hot plugin update creates the default pages it requires ([#697](https://github.com/fromcode119/framework/pull/697))
- **admin**: plugin settings tabs wrap instead of running out of reach ([#696](https://github.com/fromcode119/framework/pull/696))

## [0.2.311] - 2026-10-03

### Fixed

- **api**: harden the generic collection reads ([#692](https://github.com/fromcode119/framework/pull/692))

## [0.2.310] - 2026-10-03

### Fixed

- **core**: a plugin updated in place refreshes its field definitions ([#690](https://github.com/fromcode119/framework/pull/690))

## [0.2.309] - 2026-10-03

### Fixed

- **core**: the related-records panel's title and empty hint are translated ([#689](https://github.com/fromcode119/framework/pull/689))

## [0.2.308] - 2026-10-03

### Fixed

- **api**: plugins offered to a site are named in the console's language ([#687](https://github.com/fromcode119/framework/pull/687))
- **core**: a select option declared with an Enum member stores its string ([#686](https://github.com/fromcode119/framework/pull/686))
- **admin**: framework fields, role names and the records panel read in the console's language ([#685](https://github.com/fromcode119/framework/pull/685))

## [0.2.307] - 2026-10-02

### Fixed

- **react**: a site theme's stylesheet no longer restyles the admin ([#678](https://github.com/fromcode119/framework/pull/678))

### Performance

- **database**: prepare repeated reads once per connection; keep idle connections ([#682](https://github.com/fromcode119/framework/pull/682))
- **api**: route a plugin request straight to its own plugin's routes ([#680](https://github.com/fromcode119/framework/pull/680))

## [0.2.306] - 2026-10-02

### Fixed

- **admin**: the theme state badge reads in the console's language ([#681](https://github.com/fromcode119/framework/pull/681))

## [0.2.305] - 2026-10-02

### Fixed

- **admin**: a theme layout's name and description may be given per language ([#676](https://github.com/fromcode119/framework/pull/676))
- **versions**: history entries the framework writes read in the console's language ([#675](https://github.com/fromcode119/framework/pull/675))

## [0.2.304] - 2026-10-02

### Fixed

- **core**: a field one plugin adds to another's collection is translated by the plugin that added it ([#673](https://github.com/fromcode119/framework/pull/673))
- **react**: a late translation answer for another locale no longer wins ([#672](https://github.com/fromcode119/framework/pull/672))
- **sources**: the Add Source form says why a repository could not be read ([#671](https://github.com/fromcode119/framework/pull/671))

## [0.2.303] - 2026-10-02

### Fixed

- **plugins**: a package from another vendor cannot install over a plugin with the same slug ([#669](https://github.com/fromcode119/framework/pull/669))

## [0.2.302] - 2026-10-02

### Fixed

- **core**: judge a plugin's table access by the table the call reaches ([#667](https://github.com/fromcode119/framework/pull/667))
- **api**: a console request speaks the reader's console language ([#666](https://github.com/fromcode119/framework/pull/666))

### Performance

- **core**: hand an isolated plugin's query rows over as the JSON Postgres writes ([#665](https://github.com/fromcode119/framework/pull/665))

## [0.2.301] - 2026-10-02

### Fixed

- **default-pages**: title a created page in the site's language ([#662](https://github.com/fromcode119/framework/pull/662))

## [0.2.300] - 2026-10-02

### Fixed

- **deploy**: additive core migrations no longer force a restart deploy ([#660](https://github.com/fromcode119/framework/pull/660))

### Performance

- **core**: cut per-request work on isolated plugin routes; refuse SQL in limit/offset ([#661](https://github.com/fromcode119/framework/pull/661))

## [0.2.299] - 2026-10-01

### Added

- **storefront**: a one-time notice a redirect hands the storefront ([#657](https://github.com/fromcode119/framework/pull/657))

## [0.2.298] - 2026-10-01

### Added

- **notifications**: web push, texts through provider plugins, and the console's own notifications ([#645](https://github.com/fromcode119/framework/pull/645))

## [0.2.297] - 2026-10-01

### Performance

- **api**: /system/frontend keeps each site's parts per content revision ([#653](https://github.com/fromcode119/framework/pull/653))

## [0.2.296] - 2026-10-01

### Fixed

- **frontend**: releasing an unread response never waits on its cancel ([#654](https://github.com/fromcode119/framework/pull/654))

## [0.2.295] - 2026-10-01

### Added

- **infrastructure**: the api's database connection limit is a setting, and the pool warns only on real shortages ([#651](https://github.com/fromcode119/framework/pull/651))

### Fixed

- **frontend**: every server-side fetch releases a response it does not read ([#649](https://github.com/fromcode119/framework/pull/649))

## [0.2.294] - 2026-10-01

### Fixed

- **monitoring**: probe a couple of sites at a time ([#647](https://github.com/fromcode119/framework/pull/647))

## [0.2.293] - 2026-10-01

### Fixed

- **database**: a nested scope gives back the outer scope's connection before taking its own ([#646](https://github.com/fromcode119/framework/pull/646))

### Performance

- **database**: typed-table writes assembled by our own query layer ([#636](https://github.com/fromcode119/framework/pull/636))

## [0.2.292] - 2026-10-01

### Added

- **realtime**: live events to a room a plugin admitted a browser to ([#640](https://github.com/fromcode119/framework/pull/640))

### Fixed

- **frontend**: storefront api calls release what they skip, and a slow call says why ([#642](https://github.com/fromcode119/framework/pull/642))

### Performance

- **database**: whole-table reads assembled by our own query layer ([#632](https://github.com/fromcode119/framework/pull/632))

## [0.2.291] - 2026-10-01

### Added

- **email**: plugins can read a mailbox — context.email.inbox ([#633](https://github.com/fromcode119/framework/pull/633))

### Fixed

- **deploy**: the frontend warm-up keeps Next's own hostname (re-lands #629) ([#637](https://github.com/fromcode119/framework/pull/637))

### Reverted

- a new frontend warms every site before it takes visitors (#629) ([#635](https://github.com/fromcode119/framework/pull/635))

## [0.2.290] - 2026-10-01

### Added

- **core**: a site's plugin can no longer reach into its own site ([#630](https://github.com/fromcode119/framework/pull/630))

### Fixed

- **deploy**: a new frontend warms every site before it takes visitors ([#629](https://github.com/fromcode119/framework/pull/629))

## [0.2.289] - 2026-10-01

### Performance

- **api**: cheaper collection reads — no whole-settings read per request, outgoing fields worked out once ([#621](https://github.com/fromcode119/framework/pull/621))

## [0.2.288] - 2026-10-01

### Fixed

- **monitoring**: say when email alerts are only logged ([#626](https://github.com/fromcode119/framework/pull/626))
- **monitoring**: UptimeRobot monitors carry the operator's answer timeout ([#624](https://github.com/fromcode119/framework/pull/624))

## [0.2.287] - 2026-10-01

### Fixed

- **monitoring**: UptimeRobot creates monitors through its v3 API ([#622](https://github.com/fromcode119/framework/pull/622))

## [0.2.286] - 2026-10-01

### Fixed

- **monitoring**: UptimeRobot monitors on the free plan; say when nothing delivers alerts ([#617](https://github.com/fromcode119/framework/pull/617))

## [0.2.285] - 2026-10-01

### Fixed

- **frontend**: default sign-up, verification and password pages are styled ([#616](https://github.com/fromcode119/framework/pull/616))
- **api**: storefront reads the sign-in switches the way the api applies them ([#615](https://github.com/fromcode119/framework/pull/615))

## [0.2.284] - 2026-10-01

### Fixed

- **api**: integrations save in platform scope ([#613](https://github.com/fromcode119/framework/pull/613))

## [0.2.283] - 2026-10-01

### Added

- **plugins**: context.memo — answers a plugin keeps per site until the site changes ([#601](https://github.com/fromcode119/framework/pull/601))
- **api**: run the api as several processes sharing one set of plugin processes ([#611](https://github.com/fromcode119/framework/pull/611))

### Fixed

- **admin**: list row actions honour disableCreate and disableEdit ([#609](https://github.com/fromcode119/framework/pull/609))
- **frontend**: default sign-up, verification and password pages send the CSRF token ([#607](https://github.com/fromcode119/framework/pull/607))

## [0.2.282] - 2026-10-01

### Fixed

- **core**: no error for an integration nobody set up; no boot wait for a missing sandbox; refuse out-of-range limits ([#605](https://github.com/fromcode119/framework/pull/605))
- **email**: the site's email logo stays readable in a dark-mode inbox ([#603](https://github.com/fromcode119/framework/pull/603))

## [0.2.281] - 2026-10-01

### Fixed

- **admin**: a platform-only integration link opened in a site says where it lives ([#604](https://github.com/fromcode119/framework/pull/604))

## [0.2.280] - 2026-10-01

### Performance

- **core**: less per-call work in the api's hot paths ([#597](https://github.com/fromcode119/framework/pull/597))
- **plugin-host**: a plugin keeps its settings reads per site and revision ([#596](https://github.com/fromcode119/framework/pull/596))

## [0.2.279] - 2026-10-01

### Added

- **monitoring**: an api error alert names the routes that failed ([#599](https://github.com/fromcode119/framework/pull/599))

### Fixed

- **deploy**: the api owns plugins/tenants, where sites' uploads go ([#598](https://github.com/fromcode119/framework/pull/598))

## [0.2.278] - 2026-10-01

### Added

- **core**: run plugins sites upload in a sandbox of their own ([#593](https://github.com/fromcode119/framework/pull/593))

### Fixed

- **react**: the storefront config no longer replaces the admin's collections ([#592](https://github.com/fromcode119/framework/pull/592))

## [0.2.277] - 2026-10-01

### Added

- **monitoring**: the platform watches itself, and outside services can watch it too ([#590](https://github.com/fromcode119/framework/pull/590))

## [0.2.276] - 2026-10-01

### Added

- **core**: hold site plugins to a disk and a process limit ([#588](https://github.com/fromcode119/framework/pull/588))

## [0.2.275] - 2026-10-01

### Fixed

- **plugin-host**: a newer plugin process's route declaration takes effect ([#586](https://github.com/fromcode119/framework/pull/586))
- **plugin-host**: keep each site's peer snapshot apart in the guest ([#585](https://github.com/fromcode119/framework/pull/585))

## [0.2.274] - 2026-10-01

### Fixed

- **plugins**: context.email is typed as what it really is ([#579](https://github.com/fromcode119/framework/pull/579))
- **auth**: a logout that cannot revoke its session is logged, not swallowed ([#583](https://github.com/fromcode119/framework/pull/583))

### Performance

- **plugins**: anonymous response cache, path-scoped plugin middleware, less per-request work ([#578](https://github.com/fromcode119/framework/pull/578))

## [0.2.273] - 2026-10-01

### Fixed

- **deps**: upgrade packages with known critical and high vulnerabilities ([#575](https://github.com/fromcode119/framework/pull/575))
- **security**: send the security headers the api and storefront were missing ([#580](https://github.com/fromcode119/framework/pull/580))
- **api**: an origin CORS refuses gets no allow headers, not a 500 ([#577](https://github.com/fromcode119/framework/pull/577))

## [0.2.272] - 2026-09-30

### Added

- **core**: hold site plugins to a share of the machine; context.fetch reaches only the public internet ([#576](https://github.com/fromcode119/framework/pull/576))

## [0.2.271] - 2026-09-30

### Added

- **api**: once-only boot and background work across api workers ([#573](https://github.com/fromcode119/framework/pull/573))
- **api**: one rate limit across every api worker ([#572](https://github.com/fromcode119/framework/pull/572))
- **core**: tell every api process when a cached copy is stale ([#569](https://github.com/fromcode119/framework/pull/569))

## [0.2.270] - 2026-09-30

### Fixed

- **auth**: social sign-in joins a site only where its registration is open ([#571](https://github.com/fromcode119/framework/pull/571))
- **admin**: a many-file media field keeps every file, and each can be removed ([#550](https://github.com/fromcode119/framework/pull/550))
- **pages**: a default page's owner values are read during its own activation ([#553](https://github.com/fromcode119/framework/pull/553))

## [0.2.269] - 2026-09-30

### Added

- **auth**: social sign-in with Google, Microsoft, GitHub and OpenID ([#565](https://github.com/fromcode119/framework/pull/565))

### Fixed

- **cli**: theme pack runs the real pack pipeline ([#566](https://github.com/fromcode119/framework/pull/566))

## [0.2.268] - 2026-09-30

### Added

- **sources**: build only commits GitHub merged ([#562](https://github.com/fromcode119/framework/pull/562))

### Performance

- **database**: remember converted column names ([#563](https://github.com/fromcode119/framework/pull/563))

## [0.2.267] - 2026-09-30

### Fixed

- **plugins**: the schema proxy exposes no raw SQL on the owner connection ([#560](https://github.com/fromcode119/framework/pull/560))

## [0.2.266] - 2026-09-30

### Performance

- **plugins**: read an isolated plugin's settings once per invocation ([#558](https://github.com/fromcode119/framework/pull/558))
- **plugins**: reuse one site-bound connection per isolated plugin invocation ([#556](https://github.com/fromcode119/framework/pull/556))

## [0.2.265] - 2026-09-30

### Fixed

- **security**: run every plugin isolated, and give the admin a script CSP ([#554](https://github.com/fromcode119/framework/pull/554))

## [0.2.264] - 2026-09-30

### Fixed

- **plugins**: plugin migrations run on the plugin's schema proxy, not the owner connection ([#552](https://github.com/fromcode119/framework/pull/552))

## [0.2.263] - 2026-09-30

### Added

- **plugins**: named schema repairs for plugin migrations ([#549](https://github.com/fromcode119/framework/pull/549))

### Performance

- **database**: stop asking the catalog before every Postgres read ([#548](https://github.com/fromcode119/framework/pull/548))

## [0.2.262] - 2026-09-30

### Fixed

- **frontend**: apply plugin content transformers in the server render ([#544](https://github.com/fromcode119/framework/pull/544))

### Performance

- **api**: remove the request-path costs a load test found ([#538](https://github.com/fromcode119/framework/pull/538))

## [0.2.261] - 2026-09-30

### Added

- **pages**: a plugin's default page can be switched on per site by one of its settings ([#542](https://github.com/fromcode119/framework/pull/542))

### Fixed

- **react**: the @fromcode119/react runtime module declares each export once ([#539](https://github.com/fromcode119/framework/pull/539))
- **admin**: a structured field's key names are translated like the rest of the field ([#536](https://github.com/fromcode119/framework/pull/536))
- **dev**: the dev containers mount the storefront's i18n and the admin's public folder ([#535](https://github.com/fromcode119/framework/pull/535))
- **security**: contain site-uploaded and platform extensions ([#541](https://github.com/fromcode119/framework/pull/541))
- **plugins**: an update to a plugin in error replaces its process ([#543](https://github.com/fromcode119/framework/pull/543))

## [0.2.260] - 2026-09-30

### Fixed

- **tenancy**: harden site isolation — site roles, shared accounts, verified tenant binding ([#537](https://github.com/fromcode119/framework/pull/537))

## [0.2.259] - 2026-09-30

### Fixed

- **admin**: preferences saved in the platform scope persist ([#532](https://github.com/fromcode119/framework/pull/532))

## [0.2.258] - 2026-09-30

### Fixed

- **sites**: the first site takes effect by itself, and moving a site keeps its files ([#530](https://github.com/fromcode119/framework/pull/530))

## [0.2.257] - 2026-09-30

### Added

- **admin**: Infrastructure shows the IP-location switch, the installed database and its credit ([#528](https://github.com/fromcode119/framework/pull/528))
- **geo**: an IP-location database the operator switches on, and context.geo for plugins ([#527](https://github.com/fromcode119/framework/pull/527))
- **database**: aggregate — distinct counts, sums, averages and time buckets in SQL ([#526](https://github.com/fromcode119/framework/pull/526))

### Fixed

- **plugins**: a plugin gets the visitor address from the platform, and no client-written private header ([#525](https://github.com/fromcode119/framework/pull/525))

## [0.2.256] - 2026-09-30

### Fixed

- **admin**: drag dashboard widgets with the pointer — anywhere on the widget, mouse or touch ([#522](https://github.com/fromcode119/framework/pull/522))

## [0.2.255] - 2026-09-29

### Fixed

- **admin**: media and people say a site is needed instead of failing with no site ([#520](https://github.com/fromcode119/framework/pull/520))

## [0.2.254] - 2026-09-29

### Added

- **sdk**: DashboardWidgetCard for plugin dashboard widgets ([#518](https://github.com/fromcode119/framework/pull/518))

## [0.2.253] - 2026-09-29

### Added

- **admin**: a dashboard each person arranges, with widgets plugins declare ([#516](https://github.com/fromcode119/framework/pull/516))

## [0.2.252] - 2026-09-29

### Fixed

- **admin**: tidy the account menu and the media grid tiles ([#514](https://github.com/fromcode119/framework/pull/514))

## [0.2.251] - 2026-09-29

### Added

- **admin**: drop the top header; its controls live in the account menu ([#512](https://github.com/fromcode119/framework/pull/512))
- **core**: archive and restore records of any collection ([#510](https://github.com/fromcode119/framework/pull/510))

## [0.2.250] - 2026-09-29

### Fixed

- **frontend**: storefront pages hydrate cleanly and speak the site's language ([#489](https://github.com/fromcode119/framework/pull/489))

## [0.2.249] - 2026-09-29

### Added

- **core**: default page content names the site it is created for ([#508](https://github.com/fromcode119/framework/pull/508))

## [0.2.248] - 2026-09-29

### Added

- **admin**: the console speaks each reader's own language ([#506](https://github.com/fromcode119/framework/pull/506))

## [0.2.247] - 2026-09-29

### Fixed

- **email**: a theme logo picked as the email logo reaches the emails ([#503](https://github.com/fromcode119/framework/pull/503))
- **admin**: General settings saves only what changed ([#504](https://github.com/fromcode119/framework/pull/504))

## [0.2.246] - 2026-09-29

### Added

- **email**: one email logo per site, on every email it sends ([#501](https://github.com/fromcode119/framework/pull/501))

## [0.2.245] - 2026-09-28

### Added

- **admin**: the whole console in the chosen language ([#487](https://github.com/fromcode119/framework/pull/487))

### Fixed

- **admin**: a picked media field previews a site's file on the site's host ([#499](https://github.com/fromcode119/framework/pull/499))

## [0.2.244] - 2026-09-28

### Fixed

- **frontend**: a site without its own favicon gets the framework mark, not an empty 204 ([#497](https://github.com/fromcode119/framework/pull/497))

## [0.2.243] - 2026-09-28

### Added

- **release**: CHANGELOG.md rebuilt from the release history, and kept current ([#495](https://github.com/fromcode119/framework/pull/495))

### Fixed

- **admin**: the Security screen saves only what the operator changed ([#494](https://github.com/fromcode119/framework/pull/494))

## [0.2.242] - 2026-09-28

### Added

- **storefront**: hide email addresses and phone numbers from harvesters ([#492](https://github.com/fromcode119/framework/pull/492))

## [0.2.241] - 2026-09-28

### Fixed

- **frontend**: give themed native routes their page's head ([#488](https://github.com/fromcode119/framework/pull/488))
- **certificates**: show what happens after a token save or host switch ([#486](https://github.com/fromcode119/framework/pull/486))

## [0.2.240] - 2026-09-28

### Fixed

- **plugins**: decrypt secret settings on read; export TokenEmailPreferencesPanel to plugin bundles ([#472](https://github.com/fromcode119/framework/pull/472))

## [0.2.239] - 2026-09-28

### Fixed

- **admin**: a user without user management can open and edit their own account ([#483](https://github.com/fromcode119/framework/pull/483))

## [0.2.238] - 2026-09-28

### Fixed

- **plugins**: settings hooks of an isolated plugin no longer 500, and a refused save says why ([#480](https://github.com/fromcode119/framework/pull/480))

## [0.2.237] - 2026-09-28

### Fixed

- **admin**: plugin actions on a collection screen follow the plugin's permission ([#479](https://github.com/fromcode119/framework/pull/479))

## [0.2.236] - 2026-09-28

### Fixed

- **admin**: a site's person opened with no site selected says where it lives ([#477](https://github.com/fromcode119/framework/pull/477))

## [0.2.235] - 2026-09-28

### Added

- **roles**: per-collection permissions a role editor can actually grant ([#475](https://github.com/fromcode119/framework/pull/475))

## [0.2.234] - 2026-09-28

### Fixed

- **admin**: deleting a person asks in the admin's confirmation dialog ([#473](https://github.com/fromcode119/framework/pull/473))
- **arch-guard**: the peer-surface guard checks every class a publicAPI map draws on ([#471](https://github.com/fromcode119/framework/pull/471))

## [0.2.233] - 2026-09-28

### Fixed

- **sources**: build appearances instead of copying their source ([#469](https://github.com/fromcode119/framework/pull/469))

## [0.2.232] - 2026-09-28

### Fixed

- **core**: tenant-import upserts _system_meta so a site owns its own settings ([#467](https://github.com/fromcode119/framework/pull/467))
- **plugins**: a site's own plugin reaches only an allowlisted runtime surface ([#466](https://github.com/fromcode119/framework/pull/466))

## [0.2.231] - 2026-09-28

### Fixed

- **deploy**: plugin processes cannot read platform secrets ([#464](https://github.com/fromcode119/framework/pull/464))

## [0.2.230] - 2026-09-27

### Added

- **auth**: a read-only inspector role ([#462](https://github.com/fromcode119/framework/pull/462))

## [0.2.229] - 2026-09-27

### Fixed

- **deploy**: plugin processes can read the site's uploads and theme assets again ([#460](https://github.com/fromcode119/framework/pull/460))

## [0.2.228] - 2026-09-27

### Fixed

- **api**: the console never reuses another site's frontend metadata ([#458](https://github.com/fromcode119/framework/pull/458))
- **sdk**: a theme's @fromcode119/sdk/admin imports resolve in the admin ([#457](https://github.com/fromcode119/framework/pull/457))
- **admin**: a switch's label toggles it, and its className applies ([#456](https://github.com/fromcode119/framework/pull/456))

## [0.2.227] - 2026-09-27

### Fixed

- **admin**: a refused save says why in the save bar ([#454](https://github.com/fromcode119/framework/pull/454))
- **arch-guard**: block-field-conformance reads renderers the way they are written ([#453](https://github.com/fromcode119/framework/pull/453))
- **admin**: the records hub follows the admin's dark mode ([#452](https://github.com/fromcode119/framework/pull/452))
- **admin**: fact grids collapse to one column in narrow containers ([#449](https://github.com/fromcode119/framework/pull/449))

## [0.2.226] - 2026-09-27

### Added

- **api**: a record guard hook, and bulk deletes fire beforeDelete ([#446](https://github.com/fromcode119/framework/pull/446))

## [0.2.225] - 2026-09-27

### Added

- **plugins**: a site may upload plugins of its own, isolated and bounded ([#444](https://github.com/fromcode119/framework/pull/444))

## [0.2.224] - 2026-09-27

### Added

- **admin**: built-in HtmlEditor field with sandboxed live preview ([#441](https://github.com/fromcode119/framework/pull/441))

### Fixed

- **settings**: the site theme upload limits are visible and editable ([#440](https://github.com/fromcode119/framework/pull/440))
- no deployment-specific values in the framework ([#439](https://github.com/fromcode119/framework/pull/439))
- **arch-guard**: a contract beside a class fails the build, exported or not ([#442](https://github.com/fromcode119/framework/pull/442))

## [0.2.223] - 2026-09-27

### Added

- **plugins**: the platform offers plugins to sites; a site switches them on for itself ([#436](https://github.com/fromcode119/framework/pull/436))

### Fixed

- **marketplace**: extension kinds and offer origin come from enums, never guessed ([#437](https://github.com/fromcode119/framework/pull/437))

## [0.2.222] - 2026-09-27

### Added

- **themes**: a site adds a marketplace theme to itself ([#434](https://github.com/fromcode119/framework/pull/434))
- **admin**: PersonField — pick a person from People; People search finds everyone ([#433](https://github.com/fromcode119/framework/pull/433))

## [0.2.221] - 2026-09-27

### Fixed

- **themes**: a site's own themes are its own, and a site can upload one ([#431](https://github.com/fromcode119/framework/pull/431))

## [0.2.220] - 2026-09-27

### Added

- **admin**: menu items can require a permission; site-scoped role edits for plugins ([#428](https://github.com/fromcode119/framework/pull/428))

## [0.2.219] - 2026-09-27

### Added

- **plugins**: replace the extension-host without a gap ([#426](https://github.com/fromcode119/framework/pull/426))

### Fixed

- **admin**: a plugin's raw definition is the platform's, and its dialog covers the page ([#427](https://github.com/fromcode119/framework/pull/427))
- **storefront**: a plugin install no longer restarts the frontend ([#425](https://github.com/fromcode119/framework/pull/425))

## [0.2.218] - 2026-09-27

### Fixed

- **plugins**: a plugin process reads theme overrides through the host ([#423](https://github.com/fromcode119/framework/pull/423))

## [0.2.217] - 2026-09-27

### Fixed

- **plugins**: a relaunched plugin runs its per-site data work ([#421](https://github.com/fromcode119/framework/pull/421))
- **plugins**: installing a plugin no longer freezes the api ([#419](https://github.com/fromcode119/framework/pull/419))

## [0.2.216] - 2026-09-27

### Fixed

- **core**: plugin templates use the site's theme, not the platform's ([#418](https://github.com/fromcode119/framework/pull/418))

## [0.2.215] - 2026-09-27

### Fixed

- **sources**: one build per source at a time ([#416](https://github.com/fromcode119/framework/pull/416))
- **local**: plugin code loads this checkout's built packages ([#415](https://github.com/fromcode119/framework/pull/415))

## [0.2.214] - 2026-09-27

### Fixed

- **local**: the local stack runs its own extension-host ([#413](https://github.com/fromcode119/framework/pull/413))
- **plugins**: a paused plugin is not asked about plugins:ready ([#411](https://github.com/fromcode119/framework/pull/411))

## [0.2.213] - 2026-09-27

### Added

- **emails**: framework emails from data, per site theme, in the site's language ([#409](https://github.com/fromcode119/framework/pull/409))
- **core**: plugins read the current site's theme variables ([#406](https://github.com/fromcode119/framework/pull/406))

### Fixed

- **deploy**: use every compose file the box declares ([#410](https://github.com/fromcode119/framework/pull/410))

## [0.2.212] - 2026-09-27

### Fixed

- **deploy**: a gateway's redirect to https counts as up ([#407](https://github.com/fromcode119/framework/pull/407))

## [0.2.211] - 2026-09-27

### Fixed

- **deploy**: see the edge, and require the platform to answer publicly ([#404](https://github.com/fromcode119/framework/pull/404))

## [0.2.210] - 2026-09-27

### Added

- **gateway**: replace the gateway without dropping a request ([#402](https://github.com/fromcode119/framework/pull/402))

## [0.2.209] - 2026-09-27

### Fixed

- **plugins**: a replaced plugin process leaves no middleware behind ([#400](https://github.com/fromcode119/framework/pull/400))

## [0.2.208] - 2026-09-27

### Added

- **plugins**: collection hooks can ask who is acting ([#393](https://github.com/fromcode119/framework/pull/393))

### Fixed

- **admin**: the deploy mode says what happens to the extension-host ([#399](https://github.com/fromcode119/framework/pull/399))
- **admin**: inside a site, the plugins area offers only the site's own part ([#398](https://github.com/fromcode119/framework/pull/398))
- **admin,api**: the Process card tells the truth about extension-host; page lookups skip unreadable collections ([#396](https://github.com/fromcode119/framework/pull/396))
- **plugins**: an older extension-host does not stop plugins from starting ([#395](https://github.com/fromcode119/framework/pull/395))

## [0.2.207] - 2026-09-26

### Added

- **plugins**: a new api takes over running plugin processes ([#392](https://github.com/fromcode119/framework/pull/392))
- **plugins**: record what a plugin declares to the api ([#391](https://github.com/fromcode119/framework/pull/391))

## [0.2.206] - 2026-09-26

### Added

- **plugins**: start plugin processes in an optional extension-host container ([#389](https://github.com/fromcode119/framework/pull/389))
- **deploy**: a deploy brings the box's compose files to the release's ([#388](https://github.com/fromcode119/framework/pull/388))

## [0.2.205] - 2026-09-26

### Added

- **plugins**: version handshake, and a plugin process that accepts a second api ([#385](https://github.com/fromcode119/framework/pull/385))

## [0.2.204] - 2026-09-26

### Fixed

- **frontend**: plugin-declared root files (.txt/.xml) are actually served ([#384](https://github.com/fromcode119/framework/pull/384))

## [0.2.203] - 2026-09-26

### Added

- **plugins**: replace a plugin's process without a gap ([#382](https://github.com/fromcode119/framework/pull/382))

### Fixed

- **plugins**: saving a plugin's memory and timeout limits works again ([#381](https://github.com/fromcode119/framework/pull/381))

## [0.2.202] - 2026-09-26

### Fixed

- **email**: the SMTP sender survives the provider's second normalize ([#379](https://github.com/fromcode119/framework/pull/379))

## [0.2.201] - 2026-09-26

### Fixed

- **core**: keep an external image URL at the root of its host ([#377](https://github.com/fromcode119/framework/pull/377))

## [0.2.200] - 2026-09-26

### Fixed

- **core**: refuse the platform mail fallback when the platform only has the mock ([#370](https://github.com/fromcode119/framework/pull/370))
- **email**: plugin mail is sent from the configured From Address ([#371](https://github.com/fromcode119/framework/pull/371))

## [0.2.199] - 2026-09-26

### Added

- **plugins**: each plugin process records what it registered; the admin shows its process ([#374](https://github.com/fromcode119/framework/pull/374))

### Fixed

- **plugins**: isolated plugins' middleware runs, and survives a restart ([#373](https://github.com/fromcode119/framework/pull/373))

## [0.2.198] - 2026-09-26

### Added

- **deploy**: rolling deploys without the 45 s outage, chosen in the admin ([#367](https://github.com/fromcode119/framework/pull/367))

### Fixed

- **core**: seed a new site with only the plugins it runs ([#364](https://github.com/fromcode119/framework/pull/364))

### Performance

- **sdk**: a plugin process no longer loads the whole api ([#369](https://github.com/fromcode119/framework/pull/369))

## [0.2.197] - 2026-09-26

### Fixed

- **admin**: the permalink box and a theme's Open Site name the site's own address ([#366](https://github.com/fromcode119/framework/pull/366))

## [0.2.196] - 2026-09-26

### Fixed

- **admin**: open Preview on the site's own storefront, not the console ([#361](https://github.com/fromcode119/framework/pull/361))

## [0.2.195] - 2026-09-26

### Performance

- **plugins**: a plugin process no longer loads drizzle, the database package or node-cron at boot ([#362](https://github.com/fromcode119/framework/pull/362))

## [0.2.194] - 2026-09-26

### Performance

- **runtime**: serve the lucide-react namespace module as a static asset ([#359](https://github.com/fromcode119/framework/pull/359))

## [0.2.193] - 2026-09-26

### Performance

- **frontend**: hydrate the storefront as a transition ([#357](https://github.com/fromcode119/framework/pull/357))

## [0.2.192] - 2026-09-26

### Performance

- **frontend**: inline the layout stylesheet in the storefront document ([#355](https://github.com/fromcode119/framework/pull/355))

## [0.2.191] - 2026-09-26

### Fixed

- **api**: room for one process per plugin ([#352](https://github.com/fromcode119/framework/pull/352))
- **frontend**: a tap made before the storefront runtime boots is not lost ([#349](https://github.com/fromcode119/framework/pull/349))

### Performance

- **frontend**: anonymous visitors get the rendered page from a cache ([#353](https://github.com/fromcode119/framework/pull/353))

## [0.2.190] - 2026-09-25

### Fixed

- **frontend**: the islands document loads every plugin bundle again ([#350](https://github.com/fromcode119/framework/pull/350))

## [0.2.189] - 2026-09-25

### Performance

- **frontend**: every storefront serves the islands document ([#347](https://github.com/fromcode119/framework/pull/347))

## [0.2.188] - 2026-09-25

### Fixed

- **frontend**: inlined theme css keeps its fonts when the api URL has no origin ([#343](https://github.com/fromcode119/framework/pull/343))
- **admin**: stop the site form promising that an "api." alias becomes the api ([#345](https://github.com/fromcode119/framework/pull/345))
- **people**: the admin can give a person an email ([#333](https://github.com/fromcode119/framework/pull/333))

## [0.2.187] - 2026-09-25

### Fixed

- **admin**: give "What each host serves" its own row on the site overview ([#338](https://github.com/fromcode119/framework/pull/338))

## [0.2.186] - 2026-09-25

### Fixed

- admin writes take effect without an api restart ([#336](https://github.com/fromcode119/framework/pull/336))

## [0.2.185] - 2026-09-25

### Fixed

- **tenancy**: a site's address takes its scheme from any app the deployment declares ([#339](https://github.com/fromcode119/framework/pull/339))
- **admin**: the edit header offers no status a field declares read-only ([#337](https://github.com/fromcode119/framework/pull/337))
- **api**: a cookie is set on the request's own domain, never on a public suffix ([#332](https://github.com/fromcode119/framework/pull/332))

## [0.2.184] - 2026-09-25

### Fixed

- **integrations**: a site's saved mail settings take effect without a restart ([#334](https://github.com/fromcode119/framework/pull/334))

### Performance

- **arch-guard**: stop repeating framework-only work in every extension's guard run ([#331](https://github.com/fromcode119/framework/pull/331))

## [0.2.183] - 2026-09-25

### Fixed

- **schema**: drop the NOT NULL of a plugin column nothing declares ([#326](https://github.com/fromcode119/framework/pull/326))
- **admin**: a source that cannot be saved says why, inside its dialog ([#327](https://github.com/fromcode119/framework/pull/327))

## [0.2.182] - 2026-09-25

### Fixed

- **plugins**: a plugin updated in place gets its new columns ([#323](https://github.com/fromcode119/framework/pull/323))

## [0.2.181] - 2026-09-25

### Fixed

- **storefront**: an account section opened directly renders the account page ([#320](https://github.com/fromcode119/framework/pull/320))

## [0.2.180] - 2026-09-25

### Fixed

- form webhooks keep their bytes; a new plugin can be activated ([#313](https://github.com/fromcode119/framework/pull/313))

## [0.2.179] - 2026-09-24

### Fixed

- **auth**: a site's own auth settings, name and address win on its requests ([#314](https://github.com/fromcode119/framework/pull/314))
- **arch-guard**: scoped plugin-ui-types checks its scope; seed content is not a boundary break ([#311](https://github.com/fromcode119/framework/pull/311))

## [0.2.178] - 2026-09-24

### Fixed

- **auth**: a login on a site's storefront enters that site ([#309](https://github.com/fromcode119/framework/pull/309))
- **api**: scope the users collection to the selected site's members ([#310](https://github.com/fromcode119/framework/pull/310))

## [0.2.177] - 2026-09-24

### Fixed

- **admin**: name no extension in SiteScopeGate's comments ([#307](https://github.com/fromcode119/framework/pull/307))
- **admin**: a site's page opened in platform scope says so, not "not found" ([#306](https://github.com/fromcode119/framework/pull/306))
- **ci**: detect a call from an extension by its inputs, not event_name ([#305](https://github.com/fromcode119/framework/pull/305))

## [0.2.176] - 2026-09-24

### Fixed

- **admin**: a record opened through /collections moves to its plugin's route ([#303](https://github.com/fromcode119/framework/pull/303))

## [0.2.175] - 2026-09-24

### Fixed

- **admin**: the colour picker opens above its button when there is no room below ([#301](https://github.com/fromcode119/framework/pull/301))

## [0.2.174] - 2026-09-24

### Added

- **auth**: each site edits its own sign-up email in Settings → General ([#296](https://github.com/fromcode119/framework/pull/296))

### Fixed

- **admin,api**: a saved record comes back as the server stored it ([#298](https://github.com/fromcode119/framework/pull/298))
- **core**: a reply to a request whose plugin channel closed is dropped ([#297](https://github.com/fromcode119/framework/pull/297))

## [0.2.173] - 2026-09-24

### Added

- **database**: a plugin data migration can reach every site's rows ([#284](https://github.com/fromcode119/framework/pull/284))

### Fixed

- **api**: record hooks get camelCase rows and the row before the write ([#294](https://github.com/fromcode119/framework/pull/294))
- **runtime**: a theme's static JSX children no longer read as an unkeyed list ([#292](https://github.com/fromcode119/framework/pull/292))
- **themes**: structured theme settings, working save, and a real per-site default layout ([#271](https://github.com/fromcode119/framework/pull/271))
- **api**: saving a record updates its updatedAt ([#291](https://github.com/fromcode119/framework/pull/291))
- **admin**: an empty localized field names the value the site shows instead ([#290](https://github.com/fromcode119/framework/pull/290))
- **admin**: the layout picker loads after a remount, and never warns while loading ([#287](https://github.com/fromcode119/framework/pull/287))
- **frontend**: storefront pages hydrate instead of falling back on plugin markup ([#280](https://github.com/fromcode119/framework/pull/280))

## [0.2.172] - 2026-09-23

### Fixed

- **storefront**: a page-wide overlay slot, rendered beside the theme layout ([#288](https://github.com/fromcode119/framework/pull/288))

## [0.2.171] - 2026-09-23

### Added

- **plugins**: context.i18n.siteClock() — the site's timezone and 12/24-hour clock ([#285](https://github.com/fromcode119/framework/pull/285))

## [0.2.170] - 2026-09-23

### Fixed

- **plugins**: an isolated plugin's migration sees the database dialect ([#282](https://github.com/fromcode119/framework/pull/282))

## [0.2.169] - 2026-09-23

### Added

- **settings**: a site's time format — follow the language, 12- or 24-hour ([#279](https://github.com/fromcode119/framework/pull/279))

## [0.2.168] - 2026-09-23

### Fixed

- **database**: every timestamp carries its time zone ([#278](https://github.com/fromcode119/framework/pull/278))
- **admin**: the page editor names the plugin whose design fills a page ([#274](https://github.com/fromcode119/framework/pull/274))

## [0.2.167] - 2026-09-23

### Fixed

- **storefront**: a blank contract page renders its plugin's design ([#270](https://github.com/fromcode119/framework/pull/270))
- **database**: a datetime field is stored as a point in time ([#275](https://github.com/fromcode119/framework/pull/275))
- **api**: the resolve cache is keyed per site ([#269](https://github.com/fromcode119/framework/pull/269))

## [0.2.166] - 2026-09-23

### Fixed

- **database**: a collection that claims createdAt keeps its timestamp default ([#272](https://github.com/fromcode119/framework/pull/272))

## [0.2.165] - 2026-09-23

### Added

- **core**: context.signing — plugins sign links on the host, never holding the key ([#266](https://github.com/fromcode119/framework/pull/266))

### Fixed

- **tenants**: a site import does not carry a signing root this deployment cannot open ([#267](https://github.com/fromcode119/framework/pull/267))

## [0.2.164] - 2026-09-23

### Fixed

- **sources**: Check Updates says what it found ([#264](https://github.com/fromcode119/framework/pull/264))
- **api**: an access refusal on a REST read is not logged as an error ([#263](https://github.com/fromcode119/framework/pull/263))
- **core**: the saved-secret mask follows the product name ([#248](https://github.com/fromcode119/framework/pull/248))

## [0.2.163] - 2026-09-23

### Fixed

- **integrations**: a saved provider keeps the namespace of the plugin that registered it ([#261](https://github.com/fromcode119/framework/pull/261))
- **plugins**: each site's settings screen reads and saves that site's settings ([#260](https://github.com/fromcode119/framework/pull/260))
- **core**: context.i18n.defaultLocale() answers the site's language ([#259](https://github.com/fromcode119/framework/pull/259))
- **admin**: a page's save cannot land in another tab's site ([#258](https://github.com/fromcode119/framework/pull/258))

## [0.2.162] - 2026-09-23

### Added

- **core**: one platform country every module inherits ([#251](https://github.com/fromcode119/framework/pull/251))

### Fixed

- **users**: inside a site, roles are the site membership's ([#256](https://github.com/fromcode119/framework/pull/256))
- **dashboard**: a site's setup card describes that site; disk measured with df ([#255](https://github.com/fromcode119/framework/pull/255))
- **api**: give a site's uploads a URL on the site, not the platform api ([#254](https://github.com/fromcode119/framework/pull/254))
- **admin**: resolve a localized value that arrives as a JSON string ([#249](https://github.com/fromcode119/framework/pull/249))
- **admin**: an import's dropped columns are fields that are not carried, not settings ([#253](https://github.com/fromcode119/framework/pull/253))
- **deploy**: the gateway's 96M limit is below what it needs to boot ([#250](https://github.com/fromcode119/framework/pull/250))
- site creation, blank localized fields, and the storefront white frame ([#247](https://github.com/fromcode119/framework/pull/247))

## [0.2.161] - 2026-09-22

### Fixed

- **admin**: the saved-secret mask — typed controls lost on save, and a legacy default ([#245](https://github.com/fromcode119/framework/pull/245))

## [0.2.160] - 2026-09-22

### Fixed

- **core**: resolve a prefixed collection reference inside its own plugin ([#243](https://github.com/fromcode119/framework/pull/243))

## [0.2.159] - 2026-09-22

### Changed

- Scoped unlock grants, one panel vocabulary, and read-only fields that read as values ([#241](https://github.com/fromcode119/framework/pull/241))

## [0.2.158] - 2026-09-22

### Fixed

- **admin**: read-only fields stop nesting frames, and a value stops being stranded ([#239](https://github.com/fromcode119/framework/pull/239))

## [0.2.157] - 2026-09-22

### Fixed

- **structured-field**: one table, not a table inside a table ([#237](https://github.com/fromcode119/framework/pull/237))

## [0.2.156] - 2026-09-22

### Added

- **plugin-health**: say when the installed version is not the one running ([#233](https://github.com/fromcode119/framework/pull/233))

### Fixed

- **structured-field**: a recorded value reads as admin, not as a debug dump ([#235](https://github.com/fromcode119/framework/pull/235))
- **records-hub**: a record with a document is still reachable ([#234](https://github.com/fromcode119/framework/pull/234))

## [0.2.155] - 2026-09-22

### Fixed

- **extension-builder**: a local database beside the source no longer ships ([#231](https://github.com/fromcode119/framework/pull/231))

## [0.2.154] - 2026-09-22

### Added

- **arch-guard**: a peer-callable method must be in the map that exposes it ([#229](https://github.com/fromcode119/framework/pull/229))
- **arch-guard**: no runnable script is committed to the platform source ([#228](https://github.com/fromcode119/framework/pull/228))
- **arch-guard**: an extension carries no scripts/ directory ([#227](https://github.com/fromcode119/framework/pull/227))
- **core**: let a plugin ask what relates to a subject ([#226](https://github.com/fromcode119/framework/pull/226))
- **core**: point a relationship at an entity, not at another plugin's collection ([#224](https://github.com/fromcode119/framework/pull/224))
- **core**: ask entity records about any record, not only about a person ([#223](https://github.com/fromcode119/framework/pull/223))

### Fixed

- **api**: actually dispatch beforeDelete and afterDelete ([#225](https://github.com/fromcode119/framework/pull/225))
- **admin**: honor collection admin.disableCreate and admin.disableEdit ([#222](https://github.com/fromcode119/framework/pull/222))

## [0.2.153] - 2026-09-21

### Fixed

- **admin**: take the console's mount from configuration, not from the word 'admin' ([#220](https://github.com/fromcode119/framework/pull/220))

## [0.2.152] - 2026-09-21

### Fixed

- **tenants**: a site's declared admin host pins that site, like a workspace's does ([#218](https://github.com/fromcode119/framework/pull/218))

## [0.2.151] - 2026-09-21

### Added

- **tenants**: declare what each host serves, instead of reading it from the name ([#215](https://github.com/fromcode119/framework/pull/215))

## [0.2.150] - 2026-09-21

### Fixed

- **certificates**: backfill the owning site on certificate rows created without one ([#213](https://github.com/fromcode119/framework/pull/213))

## [0.2.149] - 2026-09-21

### Fixed

- **certificates**: show a host as covered when a wildcard already serves it ([#211](https://github.com/fromcode119/framework/pull/211))
- **certificates**: show certificates for hosts the platform does not route ([#210](https://github.com/fromcode119/framework/pull/210))
- **deploy**: mount private storage, or its files vanish on the next upgrade ([#209](https://github.com/fromcode119/framework/pull/209))

## [0.2.148] - 2026-09-21

### Added

- **certificates**: per-site Cloudflare DNS token, platform as fallback ([#204](https://github.com/fromcode119/framework/pull/204))

### Fixed

- **certificates**: a wildcard certificate now serves the subdomains it covers ([#207](https://github.com/fromcode119/framework/pull/207))
- **deploy**: publish the gateway's TLS listener so GATEWAY_TLS_PORT is reachable ([#206](https://github.com/fromcode119/framework/pull/206))
- **frontend**: load the plugin bundles the server render mounted before hydrating ([#205](https://github.com/fromcode119/framework/pull/205))

## [0.2.147] - 2026-09-21

### Changed

- Time picker for the admin, and stop advertising pages that do not exist ([#202](https://github.com/fromcode119/framework/pull/202))

## [0.2.146] - 2026-09-21

### Fixed

- **tenancy**: a boot-time meta write can no longer blank every tenant ([#200](https://github.com/fromcode119/framework/pull/200))

## [0.2.145] - 2026-09-21

### Fixed

- **plugins**: an isolated plugin's public API must survive the portable view ([#198](https://github.com/fromcode119/framework/pull/198))

## [0.2.144] - 2026-09-21

### Fixed

- **plugins**: the peer snapshot reports each peer's function count ([#196](https://github.com/fromcode119/framework/pull/196))

## [0.2.143] - 2026-09-21

### Fixed

- **plugins**: the peer signature must cover a peer's function names ([#194](https://github.com/fromcode119/framework/pull/194))

## [0.2.142] - 2026-09-20

### Fixed

- **plugins**: refresh a guest's peer snapshot before each forwarded request ([#192](https://github.com/fromcode119/framework/pull/192))

## [0.2.141] - 2026-09-20

### Fixed

- **plugins**: the peer snapshot says how many plugins it walked ([#190](https://github.com/fromcode119/framework/pull/190))

## [0.2.140] - 2026-09-20

### Fixed

- **plugins**: never hide a peer refusal, including 'exposes no public API' ([#188](https://github.com/fromcode119/framework/pull/188))

## [0.2.139] - 2026-09-20

### Fixed

- **plugins**: split the guest peer namespace out, restoring the file-size guard ([#186](https://github.com/fromcode119/framework/pull/186))
- **plugins**: a guest says which peers it actually holds when a lookup misses ([#185](https://github.com/fromcode119/framework/pull/185))

## [0.2.138] - 2026-09-20

### Fixed

- **plugins**: say why a peer was withheld from a guest ([#183](https://github.com/fromcode119/framework/pull/183))

### Changed

- Restore a site from the admin; empty the scripts directory ([#182](https://github.com/fromcode119/framework/pull/182))

## [0.2.137] - 2026-09-20

### Added

- **tenant**: a row belonging to nobody can no longer be written ([#177](https://github.com/fromcode119/framework/pull/177))
- **tenant**: an import keeps the id map it built ([#173](https://github.com/fromcode119/framework/pull/173))

### Fixed

- **tenant**: refuse to remove isolation while several sites still own data ([#178](https://github.com/fromcode119/framework/pull/178))
- **tenant**: put back the ON DELETE actions an earlier migration dropped ([#176](https://github.com/fromcode119/framework/pull/176))
- **tenant**: widen only the tables that can take the key, and keep what the references do ([#175](https://github.com/fromcode119/framework/pull/175))
- **arch-guard**: refuse a scope that resolves to nothing ([#172](https://github.com/fromcode119/framework/pull/172))
- **sdk**: plugin stylesheets have not built since the admin config became TypeScript ([#171](https://github.com/fromcode119/framework/pull/171))

### Changed

- Each site gets its own id space, so an import keeps the ids it arrives with ([#174](https://github.com/fromcode119/framework/pull/174))

## [0.2.136] - 2026-09-20

### Added

- **tenant**: seal archives from the admin, and delete a site from a shell ([#168](https://github.com/fromcode119/framework/pull/168))
- **admin**: say what an import will do, in the words of someone who runs a shop ([#167](https://github.com/fromcode119/framework/pull/167))

### Fixed

- **tenant**: ask whether the archive's secrets open here, instead of assuming they do not ([#165](https://github.com/fromcode119/framework/pull/165))

## [0.2.135] - 2026-09-19

### Added

- **tenant**: let a json field declare where ids live inside its document ([#162](https://github.com/fromcode119/framework/pull/162))

### Fixed

- **tenant**: re-point references whose target table the row itself names ([#160](https://github.com/fromcode119/framework/pull/160))

## [0.2.134] - 2026-09-19

### Fixed

- **admin**: one heading for the things to check, and no jargon in a caption that is always visible ([#158](https://github.com/fromcode119/framework/pull/158))

## [0.2.133] - 2026-09-19

### Fixed

- **admin**: the framework's own kinds are not the shop's, and the tick follows the sentence ([#156](https://github.com/fromcode119/framework/pull/156))

## [0.2.132] - 2026-09-19

### Fixed

- **admin**: the import headline names things, not telemetry ([#153](https://github.com/fromcode119/framework/pull/153))

## [0.2.131] - 2026-09-19

### Added

- **tenants**: the migration CLIs carry the transit passphrase, and a guide says how ([#148](https://github.com/fromcode119/framework/pull/148))
- **tenants**: the archive carries its secrets, and says whether it can ([#146](https://github.com/fromcode119/framework/pull/146))
- **security**: a secret can travel between deployments without ever being at rest in the clear ([#145](https://github.com/fromcode119/framework/pull/145))
- **arch-guard**: guard copy rendered from .tsx instead of i18n ([#140](https://github.com/fromcode119/framework/pull/140))

### Fixed

- **admin**: the import screen reads like a shop, not a database ([#150](https://github.com/fromcode119/framework/pull/150))
- **tenants**: an older schema's flat columns fold into the field that replaced them ([#144](https://github.com/fromcode119/framework/pull/144))
- **tenants**: imported content points at the renamed upload, not the original name ([#142](https://github.com/fromcode119/framework/pull/142))

## [0.2.130] - 2026-09-19

### Fixed

- **tenants**: the import says when a secret arrives unreadable ([#138](https://github.com/fromcode119/framework/pull/138))

## [0.2.129] - 2026-09-19

### Fixed

- **admin**: a wrapped field label no longer drops its control below the row ([#136](https://github.com/fromcode119/framework/pull/136))

### Changed

- Redesign import plan 'What the import will do' to lead with arrivals ([#135](https://github.com/fromcode119/framework/pull/135))

## [0.2.128] - 2026-09-18

### Added

- **admin**: structured read-only and address field components ([#131](https://github.com/fromcode119/framework/pull/131))

### Fixed

- **extension-builder**: the migration step looks where migrations actually live ([#132](https://github.com/fromcode119/framework/pull/132))

## [0.2.127] - 2026-09-18

### Fixed

- **tenants**: explain the empty group, label rows, separate export notes ([#125](https://github.com/fromcode119/framework/pull/125))
- **cli**: plugin dev records what the BUILD stamped, not a later edit ([#129](https://github.com/fromcode119/framework/pull/129))
- **frontend**: the two site status bars stack instead of covering each other ([#127](https://github.com/fromcode119/framework/pull/127))
- **core**: a peer whose process is down is absent, not broken ([#126](https://github.com/fromcode119/framework/pull/126))

## [0.2.126] - 2026-09-18

### Fixed

- **cli**: plugin build produces a real bundle instead of exiting 0 ([#113](https://github.com/fromcode119/framework/pull/113))
- **tenants**: the import preview says what it means, not what it does ([#123](https://github.com/fromcode119/framework/pull/123))

## [0.2.125] - 2026-09-18

### Changed

- arch-guard: single-export-module guard + interface-in-class-file fix ([#120](https://github.com/fromcode119/framework/pull/120))

## [0.2.124] - 2026-09-18

### Fixed

- **core**: keep the operator's sandbox and plugin config across a hot install ([#117](https://github.com/fromcode119/framework/pull/117))

## [0.2.123] - 2026-09-18

### Added

- **react**: add an error boundary at every plugin/theme mount point ([#114](https://github.com/fromcode119/framework/pull/114))

### Fixed

- **core**: an empty string survives import in every character column, not two of them ([#115](https://github.com/fromcode119/framework/pull/115))
- **core**: the framework names no extension, not even in a fixture ([#116](https://github.com/fromcode119/framework/pull/116))

## [0.2.122] - 2026-09-18

### Fixed

- **core**: resolve plugin ui/migrations layout on hot install ([#110](https://github.com/fromcode119/framework/pull/110))
- **core**: stop tenant import writing JSON text columns as arrays ([#111](https://github.com/fromcode119/framework/pull/111))
- **core**: forward an isolated plugin's i18n registrations to the host ([#106](https://github.com/fromcode119/framework/pull/106))

## [0.2.121] - 2026-09-18

### Fixed

- **admin**: make the Sources list readable, and let its actions sit on the row ([#108](https://github.com/fromcode119/framework/pull/108))
- **core**: rate limit settings are platform-scoped, not per-site ([#107](https://github.com/fromcode119/framework/pull/107))

## [0.2.120] - 2026-09-18

### Fixed

- **frontend**: find the runtime manifest from the package, not the cwd ([#103](https://github.com/fromcode119/framework/pull/103))
- **cli**: theme dev ignores the entry file the compiler writes ([#102](https://github.com/fromcode119/framework/pull/102))

## [0.2.119] - 2026-09-18

### Fixed

- **cli**: theme build/dev drive the real Vite pipeline ([#100](https://github.com/fromcode119/framework/pull/100))

## [0.2.118] - 2026-09-18

### Added

- **arch-guard**: an extension may import only what the SDK import map publishes ([#97](https://github.com/fromcode119/framework/pull/97))

### Fixed

- **frontend**: the storefront had no dev loop ([#96](https://github.com/fromcode119/framework/pull/96))

## [0.2.117] - 2026-09-18

### Fixed

- **react**: the storefront SDK map was missing CookieSameSite ([#94](https://github.com/fromcode119/framework/pull/94))

## [0.2.116] - 2026-09-17

### Fixed

- **admin**: name the UI contracts a plugin has to satisfy ([#91](https://github.com/fromcode119/framework/pull/91))

## [0.2.115] - 2026-09-17

### Fixed

- **core**: mint a site preview grant bound to the site, not the platform ([#87](https://github.com/fromcode119/framework/pull/87))
- **core**: split settings-registry file, stop naming Cloudflare in generic settings code ([#86](https://github.com/fromcode119/framework/pull/86))

### Changed

- Every framework arch-guard at zero — no baselines, no allowlists ([#89](https://github.com/fromcode119/framework/pull/89))

## [0.2.114] - 2026-09-16

### Fixed

- **security**: real visitor IP through Cloudflare + Cloudflare provider organization ([#84](https://github.com/fromcode119/framework/pull/84))

## [0.2.113] - 2026-09-16

### Added

- **core**: platform-owned wildcard certificates via Cloudflare DNS-01 ([#81](https://github.com/fromcode119/framework/pull/81))

## [0.2.112] - 2026-09-16

### Changed

- A platform admin standing in a site sees that site only ([#80](https://github.com/fromcode119/framework/pull/80))

## [0.2.111] - 2026-09-16

### Fixed

- **files**: private file shares belong to the site that sent them ([#78](https://github.com/fromcode119/framework/pull/78))
- **admin**: a platform screen refuses to render inside a site ([#77](https://github.com/fromcode119/framework/pull/77))

## [0.2.110] - 2026-09-16

### Fixed

- **admin**: stepping into a site leaves the platform's own screens behind ([#74](https://github.com/fromcode119/framework/pull/74))

## [0.2.109] - 2026-09-16

### Fixed

- **sources**: the update button works, and the version panel is usable ([#72](https://github.com/fromcode119/framework/pull/72))

## [0.2.108] - 2026-09-16

### Fixed

- **core**: an isolated plugin can ask for its site's base URLs ([#70](https://github.com/fromcode119/framework/pull/70))

## [0.2.107] - 2026-09-16

### Fixed

- **storage**: a site's uploads are written to, and served from, its own directory ([#68](https://github.com/fromcode119/framework/pull/68))

## [0.2.106] - 2026-09-16

### Added

- **core**: a site's own absolute URL, for every link that leaves the platform ([#66](https://github.com/fromcode119/framework/pull/66))

## [0.2.105] - 2026-09-16

### Added

- **sources**: show which version is running, and go back to an older one ([#64](https://github.com/fromcode119/framework/pull/64))

### Fixed

- **settings**: one marketplace_url for the platform and every site ([#63](https://github.com/fromcode119/framework/pull/63))
- **sources**: the update switch says what it depends on ([#62](https://github.com/fromcode119/framework/pull/62))
- **marketplace**: say which entries this installation built itself ([#61](https://github.com/fromcode119/framework/pull/61))
- **core**: context.users answers by site membership, inside the site, for every lookup ([#60](https://github.com/fromcode119/framework/pull/60))

## [0.2.104] - 2026-09-16

### Fixed

- a site sees only its own, across fourteen more surfaces ([#58](https://github.com/fromcode119/framework/pull/58))

## [0.2.103] - 2026-09-15

### Added

- **api**: a site gets its own marketplace and health, scoped to itself ([#55](https://github.com/fromcode119/framework/pull/55))
- a site can upload and remove its own theme ([#56](https://github.com/fromcode119/framework/pull/56))
- **core**: a theme or plugin can belong to one site instead of the platform ([#53](https://github.com/fromcode119/framework/pull/53))

## [0.2.102] - 2026-09-15

### Fixed

- **api**: scope plugin, theme and appearance listings to the bound tenant ([#49](https://github.com/fromcode119/framework/pull/49))

## [0.2.101] - 2026-09-15

### Fixed

- **core**: re-point id references a collection schema declares, not just plain columns ([#47](https://github.com/fromcode119/framework/pull/47))

## [0.2.100] - 2026-09-15

### Fixed

- **tenants**: an export carries every uploaded file, not only media-linked ones ([#44](https://github.com/fromcode119/framework/pull/44))

### Changed

- The framework names no extension, and no product's word for the admin ([#46](https://github.com/fromcode119/framework/pull/46))

## [0.2.99] - 2026-09-15

### Fixed

- **admin**: downloads from the console, and a banner that hid the navigation ([#42](https://github.com/fromcode119/framework/pull/42))

## [0.2.98] - 2026-09-15

### Added

- **auth**: show what the browser sent and was told on a tenant switch ([#40](https://github.com/fromcode119/framework/pull/40))

## [0.2.97] - 2026-09-15

### Fixed

- **tenancy**: a stale session cookie must not shadow the new one ([#38](https://github.com/fromcode119/framework/pull/38))
- **telemetry**: a digest that could not read the log says so ([#34](https://github.com/fromcode119/framework/pull/34))

### Changed

- Say when a switch did not reach the session row ([#37](https://github.com/fromcode119/framework/pull/37))
- A refused site switch says why ([#36](https://github.com/fromcode119/framework/pull/36))

## [0.2.96] - 2026-09-15

### Fixed

- **telemetry**: the weekly digest reports every site, not only the platform ([#32](https://github.com/fromcode119/framework/pull/32))

## [0.2.95] - 2026-09-15

### Fixed

- **tenancy**: deleting the site you are in must not lock you out ([#29](https://github.com/fromcode119/framework/pull/29))
- **plugins**: a peer that did not resolve is not a failed call ([#28](https://github.com/fromcode119/framework/pull/28))
- **plugins**: ask one question about whether a peer is resolvable ([#27](https://github.com/fromcode119/framework/pull/27))

## [0.2.94] - 2026-09-15

### Added

- **tenants**: import a site from a path, without a browser ([#25](https://github.com/fromcode119/framework/pull/25))
- **admin**: make the site import screen readable and stop it lying ([#22](https://github.com/fromcode119/framework/pull/22))
- **people**: own the erasure policy in the framework ([#21](https://github.com/fromcode119/framework/pull/21))

### Fixed

- **users**: a user created for a site belongs to that site ([#24](https://github.com/fromcode119/framework/pull/24))

### Changed

- Find columns nothing declares, and propose them for review ([#23](https://github.com/fromcode119/framework/pull/23))

## [0.2.93] - 2026-09-15

### Added

- **people**: own the personal-data register in the framework ([#19](https://github.com/fromcode119/framework/pull/19))
- **database**: reconcile a NOT NULL the schema no longer declares ([#18](https://github.com/fromcode119/framework/pull/18))

### Fixed

- erase EVERY person row for the subject, not the first one found

## [0.2.92] - 2026-09-15

### Added

- **schema**: create a unique that a field declares on an existing column ([#12](https://github.com/fromcode119/framework/pull/12))

### Fixed

- **dev**: mount the sdk dist, so plugins run the SDK you just built

## [0.2.91] - 2026-09-14

### Fixed

- **marketplace**: install a locally built package from disk, not from a dead URL

## [0.2.90] - 2026-09-14

### Added

- **tenancy**: a site can be marked non-production so nothing leaves it

### Fixed

- a plugin's own admin page loads that plugin's UI
- a self-deleted account is erased as thoroughly as a DSAR one

## [0.2.89] - 2026-09-14

### Added

- **sdk**: one helper for a plugin's DSAR row work, and self-delete stops duplicating core
- **core**: the framework can answer for its own personal data

### Fixed

- **ci**: the attribution guard blocked its own commit

## [0.2.88] - 2026-09-14

### Added

- **core**: retention for the audit trail, with a floor it will not cross

## [0.2.87] - 2026-09-14

### Fixed

- **api**: restore BaseController binding on plugin lifecycle and upload controllers

## [0.2.86] - 2026-09-14

### Fixed

- **core**: log retention pruned the platform's own rows and never a site's ([#40](https://github.com/fromcode119/framework/pull/40))

## [0.2.85] - 2026-09-14

### Added

- **database**: MySQL installs — 23 migrations, five driver bugs, and a backup handler
- **setup**: SQLite and MySQL are listed with why they cannot be picked; fix migration 039
- **setup**: configure the database from the browser, so a first install sets nothing

### Fixed

- **admin**: every settings page answers for its own scope, and the URLs stop lying
- **admin**: a Select's clear control was a button inside a button
- **admin**: settings save in platform scope, and scope decides the screen
- **platform**: the api refuses indexing by header, not only robots.txt
- **admin**: restore next-env.d.ts to the build variant
- **repo**: stop tracking the generated admin proxy binding
- **setup**: the founding administrator is the platform owner
- **test**: the integration suite never ran
- **setup**: say why MySQL cannot be installed, accurately
- **deploy**: run the bundled install for real, and stop claiming an unbuilt design
- **database**: SQLite can complete an install
- **deploy**: leave nothing in .env for a first install to fill in
- **copy**: a host is a domain, not an address
- **deploy**: make a first install actually startable from the shipped compose
- **admin**: stop counting the setup steps in prose

## [0.2.84] - 2026-09-14

### Fixed

- **gateway**: keep looking for the shared secret until it appears

## [0.2.83] - 2026-09-14

### Fixed

- **gateway**: share the generated internal secret with the api
- **api**: never fill a site's url onto the platform row

## [0.2.82] - 2026-09-14

_No user-facing changes._

## [0.2.81] - 2026-09-14

### Added

- **admin**: confirm the console address as the last step of setup
- **core**: let an unclaimed platform be reached, once, narrowly
- **core**: generate the bootstrap secrets when nobody supplied them
- **core**: make the api URL a setting, like the other platform hosts

### Fixed

- **admin**: drop the last 'console' from the setup copy
- **admin**: call it the admin, not the console, in operator-facing copy
- **api**: fill an EMPTY setting row from its declared default
- **frontend**: never bake a server-side address into a visitor's page
- **api**: accept a page calling the host it was served from
- **core**: the browser calls the api on its own origin, always

## [0.2.80] - 2026-09-13

### Added

- **admin**: say which settings are platform-wide, in tenant mode
- **core**: declare setting scope once, as a type-checked registry

### Fixed

- **core**: declare the two remaining platform-read settings, and guard the list
- **core**: declare admin_search_indexing a platform setting

## [0.2.79] - 2026-09-13

### Added

- **api**: answer robots.txt on the platform's own hosts

## [0.2.78] - 2026-09-13

_No user-facing changes._

## [0.2.77] - 2026-09-13

### Added

- **admin**: platform scope — leave a site, and narrow the nav to it

### Fixed

- **certificates**: stop claiming a served host cannot use HTTPS
- **certificates**: let tenants claim their own host before the platform
- **admin**: re-derive the session instead of a one-shot snapshot
- **admin**: preserve every Set-Cookie through the same-origin /api proxy

## [0.2.76] - 2026-09-13

### Changed

- Release 0.2.76
- Let a site's own people see it before it is published

## [0.2.75] - 2026-09-13

### Changed

- Release 0.2.75
- Suggest the platform's addresses instead of asking the operator to type them

## [0.2.74] - 2026-09-13

### Changed

- Release 0.2.74
- Follow redirects in the challenge pre-flight, as a validator does

## [0.2.73] - 2026-09-13

### Changed

- Release 0.2.73
- Obtain certificates automatically, and never before it can work

## [0.2.72] - 2026-09-13

### Changed

- Release 0.2.72
- Require the gateway's internal secret, and stop publishing it on port 80
- Install @testing-library/dom so the admin DOM tests can load
- Store and serve TLS certificates from the platform

## [0.2.71] - 2026-09-12

_No user-facing changes._

## [0.2.70] - 2026-09-12

_No user-facing changes._

## [0.2.69] - 2026-09-12

_No user-facing changes._

## [0.2.68] - 2026-09-12

_No user-facing changes._

## [0.2.67] - 2026-09-12

_No user-facing changes._

## [0.2.66] - 2026-09-12

_No user-facing changes._

## [0.2.65] - 2026-09-12

_No user-facing changes._

## [0.2.64] - 2026-09-12

### Fixed

- give the api the storefront url, or every theme asset is refused by CORS

## [0.2.63] - 2026-09-12

_No user-facing changes._

## [0.2.62] - 2026-09-12

_No user-facing changes._

## [0.2.61] - 2026-09-12

_No user-facing changes._

## [0.2.60] - 2026-09-12

_No user-facing changes._

## [0.2.59] - 2026-09-12

_No user-facing changes._

## [0.2.58] - 2026-09-12

_No user-facing changes._

## [0.2.57] - 2026-09-12

_No user-facing changes._

## [0.2.56] - 2026-09-12

_No user-facing changes._

## [0.2.55] - 2026-09-12

_No user-facing changes._

## [0.2.54] - 2026-09-12

_No user-facing changes._

## [0.2.53] - 2026-09-12

_No user-facing changes._

## [0.2.52] - 2026-09-12

_No user-facing changes._

## [0.2.51] - 2026-09-12

### Added

- **admin**: the loading line changes while you wait

### Fixed

- **admin**: the account row gets the selector icon
- **admin**: loading says something again, in plain words and light weight
- **admin**: plain loading copy, a bounded site list, a chevron on the account row
- **admin**: the Sources header sits flat, like every other screen's

## [0.2.50] - 2026-09-12

### Fixed

- **admin**: the Sources counters become one strip, not four panels

## [0.2.49] - 2026-09-12

### Fixed

- **admin**: the Sources screen stops inventing its own card

## [0.2.48] - 2026-09-12

_No user-facing changes._

## [0.2.47] - 2026-09-12

_No user-facing changes._

## [0.2.46] - 2026-09-12

_No user-facing changes._

## [0.2.45] - 2026-09-12

_No user-facing changes._

## [0.2.44] - 2026-09-12

### Fixed

- Settings → General could never be saved

## [0.2.43] - 2026-09-11

_No user-facing changes._

## [0.2.42] - 2026-09-11

_No user-facing changes._

## [0.2.41] - 2026-09-11

_No user-facing changes._

## [0.2.40] - 2026-09-11

_No user-facing changes._

## [0.2.39] - 2026-09-11

_No user-facing changes._

## [0.2.38] - 2026-09-11

_No user-facing changes._

## [0.2.37] - 2026-09-11

_No user-facing changes._

## [0.2.36] - 2026-09-11

_No user-facing changes._

## [0.2.35] - 2026-09-11

### Fixed

- **deploy**: give the api a writable backups directory
- install a locally built theme from where it actually is

## [0.2.34] - 2026-09-11

_No user-facing changes._

## [0.2.33] - 2026-09-11

_No user-facing changes._

## [0.2.32] - 2026-09-11

_No user-facing changes._

## [0.2.31] - 2026-09-11

### Added

- a plugin can do work that belongs to every site
- Sources is part of the framework, not a plugin

### Fixed

- per-site plugin setup happens automatically, with no plugin change
- boot-time writes to tenant-scoped tables were refused, on every boot
- an isolated plugin was told a disabled plugin was there
- a plugin's scheduled task could not reach tenant data

## [0.2.30] - 2026-09-11

### Fixed

- the parity test was scanning the whole monorepo

## [0.2.29] - 2026-09-11

### Fixed

- the theme build hit the same npm-cache wall, in its own copy of the code

## [0.2.28] - 2026-09-11

### Added

- a catalogue anything can contribute to

### Fixed

- building a source could never work in a container — four separate reasons

## [0.2.27] - 2026-09-11

### Added

- appearances build with the CLI — the last shell script is gone

### Fixed

- a stopped extension said it was never installed

## [0.2.26] - 2026-09-11

### Fixed

- the action column wrapped onto a second line

## [0.2.25] - 2026-09-11

### Added

- say when the installation cannot store credentials

## [0.2.24] - 2026-09-11

### Added

- context.secrets — credentials at rest belong to the framework

## [0.2.23] - 2026-09-11

### Fixed

- ship CA certificates — git could not open a single HTTPS repository

## [0.2.22] - 2026-09-11

### Fixed

- ship git — the Sources screen could not work without it

## [0.2.21] - 2026-09-11

### Fixed

- build extension-builder with tsmi, so its ESM half resolves its own aliases

## [0.2.20] - 2026-09-11

### Reverted

- bundling the ESM artifacts — it broke the frontend build

## [0.2.19] - 2026-09-11

### Fixed

- a bundled extension is not a plugin, and two shipped artifacts nobody loaded

## [0.2.18] - 2026-09-11

### Fixed

- a plugin screen could not be named anything but its slug

## [0.2.17] - 2026-09-11

### Fixed

- an update button that could never work, a grid nobody could read, and a version with no changelog

## [0.2.16] - 2026-09-11

### Fixed

- every plugin admin screen was blank on a split-host deployment

## [0.2.15] - 2026-09-11

### Fixed

- the update check read releases this repository does not publish
- a bundled extension is never installed at runtime, and the account menu opens beside the rail

## [0.2.14] - 2026-09-11

### Fixed

- wrong destinations, invisible icons, and an update check that could only fail
- deploy targets are local configuration, never committed

## [0.2.13] - 2026-09-11

### Added

- a deploy that proves itself and cleans up after itself

### Fixed

- the configuration width cap was an arbitrary Tailwind value, so it never existed
- the dashboard's section rules and stretched rows
- the bundled build server shipped as three files and no code

## [0.2.12] - 2026-09-11

### Added

- the build server ships WITH the framework, always on

## [0.2.11] - 2026-09-11

### Fixed

- **builder**: one module location that works in BOTH outputs

## [0.2.10] - 2026-09-11

### Fixed

- **builder**: the CLI could not run at all under ESM, and plugins had nowhere to write

## [0.2.9] - 2026-09-11

### Fixed

- **admin**: stop telling single-site installs to create a site

## [0.2.8] - 2026-09-11

### Added

- **admin**: the two dashboard faces, and an account menu that stands alone

## [0.2.7] - 2026-09-11

### Added

- **admin**: where you left off
- **admin**: a dashboard that leads with what needs doing
- **admin**: show what the machine is doing, and what runs next
- **admin**: account card at the foot of the sidebar, and a rail that fits

## [0.2.6] - 2026-09-11

### Fixed

- a fresh install could not complete setup, and its menus were white

## [0.2.5] - 2026-09-11

### Added

- **admin**: guided first-run setup, in the operator's language

### Fixed

- **admin**: show the version this build actually is

## [0.2.4] - 2026-09-11

### Fixed

- **admin**: serve /api on the admin's own origin

## [0.2.3] - 2026-09-10

### Added

- **extension-builder**: theme packing reaches parity
- **extension-builder**: build theme bundles; state plainly what is unported
- **extension-builder**: parity harness, and three bugs it caught
- **extension-builder**: generate the vite/tailwind config glue
- **cli**: build, pack and checksum commands for every extension kind
- **extension-builder**: the source-provider contract, plus archives
- **extension-builder**: reach the builder from plugins via context.extensions
- **extension-builder**: build pipeline with typed step results
- **extension-builder**: pack cleaning and the double integrity stamp
- **extension-builder**: minify and precompress built assets
- **extension-builder**: compile plugin UI styles
- **extension-builder**: build theme seeds
- **extension-builder**: compile the theme head script
- **extension-builder**: layout-agnostic workspace resolution
- **extension-builder**: scaffold the package with collected tests
- **deploy**: move HTML->PDF rendering to an opt-in sidecar

### Fixed

- **docker**: a failing npm install must fail the build
- keep runtime state out of the image, and stop the CLI loading the builder
- build-time tools are devDependencies, not production ones
- **extension-builder**: no plugin or UI-library names in framework source
- **extension-builder**: verify parity claims instead of exempting files
- **extension-builder**: write the built theme seed to dist, not into the theme
- **extension-builder**: scope parity exceptions to the extension they were seen in
- **extension-builder**: the browser require shim, and the UI step that never ran
- **core**: stop a devDep peer graph failing a plugin at boot

### Performance

- **docker**: drop platform binaries for the libc the image cannot use
- **docker**: drop the C++ toolchain from the runtime images
- **extension-builder**: minify chunks concurrently

## [0.2.2] - 2026-09-10

### Fixed

- generate the icon data before build:libs, not after

## [0.2.1] - 2026-09-10

### Fixed

- unpin marketplace-client so a version bump cannot break the image build

## [0.2.0] - 2026-09-10

### Added

- restructure collection interfaces and update imports
- Introduce new plugin context interfaces for improved structure and organization
- **theme**: add ThemePackageLayout for managing theme build outputs and update ThemeHeadModel to utilize it
- **frontend**: enhance theme loading with inlined boot script and module preload links
- **auth**: refactor authentication logic by introducing AuthTokenService for JWT handling
- **plugin**: refactor lifecycle service and introduce boot health reporter and seed runner
- **api**: Refactor server API utilities and paths
- **api**: add SystemWebhooksController for webhook management
- **database**: enhance Postgres and SQLite read operations with JSON pattern matching
- **auth**: implement host-scoped session cookies and update CSRF token handling
- **media**: enhance media asset handling with detailed info dialog and size reporting
- **scim**: enhance SCIM service with tenant resolution and scoped user access
- **auth**: add role-based permission checks and enhance permission handling
- add site access, exports, and grant dialog components
- enhance site management with export archives and storefront page handling
- implement multi-tenant role management and enhance plugin seed handling
- enhance site management with inventory handling and page rebuilding capabilities
- **queue**: add Bull and Local queue adapters with job management capabilities
- enhance plugin guest and host communication
- **webhook**: enhance webhook path handling and add tests for WebhookRouteUtils
- add integration provider and config field types to core exports
- integrate PluginUsageTracker in Override component

### Changed

- Refactor import paths across multiple packages to use absolute paths for better readability and maintainability

## [0.1.88] - 2026-08-22

### Added

- **email**: implement FrameworkEmailSender and FrameworkEmailSenderService for configurable email sending
- **auth**: disabling 2FA requires a current TOTP or unused recovery code — a bare session no longer suffices
- **plugin-manager**: integrate StorefrontRendererRefreshService for plugin installation and updates feat(theme-ssr): add support for plugin default styles in ThemeSsrMarkup and ThemeSsrHeadView test(plugin-manager): add tests for storefront renderer refresh on plugin operations test(theme-ssr): implement tests for lifting plugin default styles in ThemeSsrMarkup
- add StorefrontRendererRefreshService and integrate with ThemeManager for theme installation and activation
- **page-doc-prefetcher**: enhance slug extraction to handle localized fields and nested paths
- **database**: enhance SQLite column normalization to handle TEXT affinity and add tests for number roundtrip
- **docker**: unify appearance directory handling across services and update usage instructions
- **mcp**: deploy.ssrStatus — ask the FRONTEND what it can see
- **mcp**: restart any app of the deployment, not just the api
- enhance restart service row with detailed description and URL display

### Fixed

- **archor**: sdk-boundary versioned-path rule ignores absolute third-party URLs
- **ssr**: fail loudly when the active theme ships no server bundle
- **theme build**: server bundle must be self-contained, and the framework must not name a UI library

## [0.1.87] - 2026-08-19

### Added

- implement internal service authentication and restart functionality
- prevent copying of public assets in SSR build configuration

## [0.1.86] - 2026-08-19

### Added

- implement structured data handling and batch update services for plugins

## [0.1.85] - 2026-08-19

### Added

- enhance head-data handling and optimize timestamp comparisons in Postgres dialect

## [0.1.84] - 2026-08-18

### Added

- enhance resolution service and audit logging
- add file share feature with translations and styling

## [0.1.83] - 2026-08-13

### Added

- **database**: introduce SchemaKeyField to manage primary key declarations
- **hooks**: implement owner-scoped handler registration and cleanup to prevent duplicates
- **i18n**: implement layered translation registration for plugins and themes
- **core**: context.email.buildPreferencesUrl
- **frontend**: global /unsubscribe page
- **api**: token-authenticated email preference endpoints
- **core**: framework-owned email preferences token

### Fixed

- **api**: seed the platform locale before plugins register
- **core**: materialized pages were served as 404s
- **core**: derive singleton page slug from the whole path

## [0.1.82] - 2026-08-10

### Added

- **email**: implement email suppression service and preferences management
- enhance NamingStrategy to correctly handle Enum serialization and add tests for ScheduleType resolution
- improve raw-SQL where clause handling and add tests for unsupported shapes
- enhance plugin package validation and scaffolding

## [0.1.81] - 2026-08-07

### Added

- implement plugin settings key migration service to reconcile legacy keys with current schema
- enhance collection access policy checks and improve block field conformance logic
- add block field conformance checks and JSON view for collection editing
- Update button and input styles to use consistent radius variable for UI components
- Refactor imports to use runtime-utils and add EnumValueCoercion for better type handling
- Add build scripts for tooling, runtime, and libraries in package.json; update .dockerignore and .gitignore to include dist-packages
- Update plugin UI entry files to use global context for injected variables
- Add environment variables for themes and plugins in frontend service

### Fixed

- **build**: suppress untyped lucide deep import; drop redundant admin css-imports.d.ts

## [0.1.80] - 2026-08-03

### Changed

- Refactor code structure for improved readability and maintainability

## [0.1.79] - 2026-07-17

### Added

- Introduce AssetCacheHeaderService for managing asset cache headers and update related components

### Changed

- Add tests for PageDocPrefetcher and SsrContentShellService, enhance template matching and rendering logic

## [0.1.78] - 2026-07-16

_No user-facing changes._

## [0.1.77] - 2026-07-16

### Added

- **plugin-health**: implement plugin health notification system

## [0.1.76] - 2026-07-08

### Added

- Implement admin search service and notification inbox service

## [0.1.75] - 2026-07-05

_No user-facing changes._

## [0.1.74] - 2026-07-05

### Added

- Implement API access control with AccessLevel and ApiAccessGate

## [0.1.73] - 2026-06-26

_No user-facing changes._

## [0.1.71] - 2026-06-23

### Added

- implement admin-triggered password reset functionality and update related interfaces

## [0.1.70] - 2026-06-23

### Added

- update version to 0.1.70 and enhance boolean handling in CollectionFieldGuard
- update package versions to 0.1.69 and add sync script for version consistency

## [0.1.69] - 2026-06-23

### Added

- update version to 0.1.69 and add MeasurementSystemUtils for unit conversions
- add appearance management features

## [0.1.68] - 2026-06-20

### Added

- **media**: add list and count methods to MediaContextProxy for enhanced media record management
- **rest**: enhance export functionality to filter records by selected IDs
- **plugin**: implement stripping of host-provided dependencies from package manifest
- **database**: add isolation enforcement for forbidden table access in DatabaseContextProxy

## [0.1.67] - 2026-06-19

### Fixed

- **auth**: ensure security notifications do not block critical actions and handle errors gracefully

## [0.1.66] - 2026-06-19

### Added

- add checks for database find/count options and enforce plugin architecture

## [0.1.65] - 2026-06-10

### Added

- implement country and system locale field components with registration and utility enhancements

## [0.1.64] - 2026-06-10

### Fixed

- **data-processor**: handle UNIQUE field coercion from empty string to null

## [0.1.63] - 2026-06-10

### Added

- add marketplace URL settings and enhance plugin integrity handling

## [0.1.62] - 2026-06-09

### Added

- **account**: add account management features including translations, profile, security, and sessions panels

### Fixed

- safelist plugin arbitrary Tailwind values for production Docker builds

## [0.1.61] - 2026-06-05

### Added

- implement column management features in CollectionList and enhance error handling in form components

## [0.1.60] - 2026-06-04

_No user-facing changes._

## [0.1.59] - 2026-06-04

### Added

- add user interfaces and enhance admin component context
- **scripts**: add check-theme-override-boundary enforcement (warn mode) (Plan 2 Task 6)
- update framework to version 0.1.59 and enhance resolution contract handling
- enhance PluginLoader to validate plugin collection metadata before replacing collections
- enhance LifecycleService to clear stale error state on successful enable and add test for runtime materialization without pages collection

### Fixed

- **runtime**: expose ThemeOverrideRegistrar in the frontend react bridge (was missing → theme cms-block registrar crashed)
- **scripts**: theme-override check must not flag theme-internal overrides/ refs as plugin source

### Changed

- Refactor UI components to class-based structure for hook-free plugin compatibility

## [0.1.58] - 2026-05-25

### Added

- update package version to 0.1.58 and enhance EntityFormDataService with read-only system field extraction
- Enhance core types and interfaces for improved plugin and entity management

## [0.1.56] - 2026-05-18

### Added

- update package version to 0.1.56 and implement InteractiveCanvas context with related interfaces and components

## [0.1.55] - 2026-05-16

### Added

- enhance collection management with nested entity routes, duplicate functionality, and timezone utilities tests
- **date-time-picker**: adjust Date constructor for correct UTC handling and enhance button styles

## [0.1.54] - 2026-05-15

### Added

- update package version to 0.1.54 and enhance FieldRenderer and CollectionFieldGuard with read-only override logic

## [0.1.53] - 2026-05-14

### Added

- update package version to 0.1.53 and enhance DateTimePicker component with improved month navigation and styling
- **auth**: implement email infrastructure for verification and notifications

## [0.1.52] - 2026-05-14

### Added

- **collection-list**: implement collection list functionalities including table, row actions, and relationship cell rendering

## [0.1.51] - 2026-05-13

### Added

- update package version to 0.1.51 and enhance locale storage key handling

## [0.1.50] - 2026-05-13

### Added

- update localization handling and introduce LocalizedField component

## [0.1.49] - 2026-05-13

### Added

- update version, enhance locale handling, and implement plugin injection rendering

## [0.1.48] - 2026-05-13

### Added

- **settings**: add notification email settings and enhance telemetry recipient handling

## [0.1.47] - 2026-05-13

### Added

- **plugin**: implement PluginContextFileReader for improved file reading and management

## [0.1.46] - 2026-05-13

### Added

- **i18n**: enhance translation methods with scoped key resolution and locale normalization feat(paths): add methods for resolving current plugin root and reading templates feat(utils): extend PluginManagerInterface with theme manager support

## [0.1.45] - 2026-05-13

### Added

- update version and enhance collection preview handling with utility methods

## [0.1.44] - 2026-05-12

### Added

- **i18n**: add translateOrFallback method for improved translation handling

## [0.1.43] - 2026-05-12

### Added

- **api**: implement ApiBootstrapService for server initialization and plugin management
- add support for multiple active providers in integration configuration
- add instantiateWithConfig method to PluginContext for integration resolution
- enhance collection edit and list pages with form data handling and search optimization
- increase restart recovery timeout and improve error handling in plugin version wait service
- enhance plugin installation process with version handling and error management
- implement version handling for plugin installation and updates across services
- enhance plugin detail page with version refresh logic and marketplace version display
- refactor plugin installation process to use PluginInstallOperationService

### Fixed

- add validation to exclude specific file types in path checks
- update plugin installation endpoint to use correct base path

## [0.1.42] - 2026-05-10

### Added

- update plugin settings to encrypt sensitive fields and validate writable settings keys

### Fixed

- update plugin state service to include version in loaded plugin state

### Changed

- encrypt and mask plugin password-type settings like integrations ([#39](https://github.com/fromcode119/framework/pull/39))

## [0.1.41] - 2026-05-10

### Added

- add integration secret service for encrypting and decrypting sensitive data
- **frontend**: inject LCP image preload from theme prefetch data
- implement ThemeDataPrefetcher for server-side theme data prefetching
- update import paths for core module to use client-specific exports

### Performance

- target Chrome/Firefox/Safari >= 109/109/16 to eliminate polyfills

## [0.1.40] - 2026-05-05

### Added

- Enhance theme asset loading and improve performance

## [0.1.39] - 2026-05-02

### Added

- enhance plugin and theme installation with new archive handling and management capabilities

## [0.1.38] - 2026-05-01

### Added

- implement VersionComparisonService for enhanced version comparison logic across plugin components

## [0.1.37] - 2026-05-01

### Added

- add PluginFailureIsolationService for improved error handling during plugin registration

## [0.1.36] - 2026-04-30

### Added

- update asset caching and proxy handling in API routes, enhance theme asset loading
- **media**: add WebP optimization for images

## [0.1.35] - 2026-04-29

### Added

- implement rollback mechanism for failed plugin registration and add unregister method in PluginDefaultPageContractRegistryService

## [0.1.34] - 2026-04-29

### Added

- update plugin error handling and display in InstalledPluginsView and InstalledPluginCard chore: bump version to 0.1.34 in package.json
- implement PluginRuntimeWaitService for framework recovery and enhance plugin installation flow

### Fixed

- improve error handling during plugin initialization in LifecycleService

## [0.1.33] - 2026-04-29

_No user-facing changes._

## [0.1.32] - 2026-04-28

### Added

- update MarketplacePage to refresh installed plugins after installation and adjust useEffect dependencies
- remove Traefik label from gateway service in docker-compose
- update docker-compose to use COOLIFY_RESOURCE_UUID for Traefik network configuration
- update install route to use installOrUpdateFromMarketplace; add tests for MarketplaceRouter
- update INSTALL endpoint in AdminConstants and ApiConfig to use ApiPathUtils for path filling
- enhance MarketplacePage to display plugin features; add isFeatured, isVerified, and isTrending indicators
- adjust Traefik network configuration for gateway service; ensure proper network attachment for external requests
- add Traefik labels to services in docker-compose for network configuration
- enhance admin access control for system collections; add AsyncDataController and related interfaces; update docker-compose with new URLs
- add SectionCard and DayRangeToggle components; enhance PluginStatsList with new StatCard structure
- enhance session management with verification and improved unauthorized handling
- update marketplace URL handling and add new constants for marketplace operations
- integrate AI_ENABLED flag to control AI features across components
- add default public storage URL to request surface exclusion list
- update external proxy network name to 'coolify' in docker-compose
- add shims for React and admin components with updated .gitignore rules
- add path mapping for admin components in tsconfig
- add comments to pass-through wrappers for admin and react components
- update build script for incremental compilation and add database reference in tsconfig
- enhance plugin discovery and installation services
- implement chunked import and upload session for backups and themes
- support .tar.gz archives for plugin and theme uploads
- enhance backup import process with progress tracking and improved upload handling
- add import progress tracking to backup import functionality
- enhance backup import functionality with drag-and-drop support and error handling
- consolidate imports in system router and backup service for improved readability
- implement backup import functionality with file upload support
- add translateBaseUrlToApp method to ApplicationUrlUtils and export it in SDK index
- implement runtime location utilities for admin path handling and enhance favicon route with internal API fetching
- **api**: enhance theme asset management with public asset serving and routing
- Add context bridge hooks and provider for plugin management
- **api**: restructure middleware imports and add validation middleware
- **api**: add plugin and theme routers with CRUD operations
- add backup management for admin and database dialects
- **platform**: implement PlatformBrandingService for dynamic platform name resolution fix(env): update app version and codename in AppEnv fix(api): adjust default limit for settings collection in RESTController feat(updates): enhance UpdatesPage to display installed and latest versions accurately fix(sidebar): update branding in Sidebar component to use dynamic platform name
- **frontend**: replace unicode glyphs with inline SVG icons in StarterHero
- **frontend**: redesign StarterHero with dark Atlantis aesthetic
- **ai**: forge AI runtime updates ([#19](https://github.com/fromcode119/framework/pull/19))
- add docker-compose configuration for full-stack deployment (API, Admin, Frontend) ([#7](https://github.com/fromcode119/framework/pull/7))
- add LICENSE and SECURITY.md files with open source policy and security guidelines
- enhance API and assistant functionalities
- add ApplicationUrlUtils for URL handling and update related components
- enhance admin services and plugin loading with caching and improved error handling
- update collection utilities and components to support multi-target relations and enhance UI interactions
- enhance collection key utilities to support multiple relation targets and update related components
- enhance collection resolution logic to support global collections and aliases
- enhance collection editing with permalink functionality, normalize form data, and improve UI components
- add default page contract types and interfaces
- implement sidebar and settings layout components, add tests for sidebar and settings page, and enhance admin metadata service with system navigation metadata
- implement security settings fetching and error boundary for custom fields, enhance media relation field with improved URL handling
- add seed theme script, enhance collection services, and remove deprecated API routes
- update collection properties to use 'displayName' for consistency and add local build artifacts to .gitignore
- rename 'name' to 'displayName' in RecordVersions and Collection interfaces for consistency
- add theme assets prefix and webhooks route
- implement dynamic field options service and integrate with settings page
- enhance layout component with user ID checks and refs; update assistant preview tests for utility methods
- enhance collection management and API efficiency
- Enhance PluginsProvider with BrowserStateClient and plugin API management
- conditionally render create button in CollectionListHeader and enhance DatabaseFactory with new table methods
- update layout and field renderer for improved responsiveness and value handling
- refactor ContextRuntimeBridge and introduce builders for modular export handling
- implement SeederCallableResolver for improved seed module handling and add related tests
- add exports for admin module in SDK package
- add hook for rendering shortcodes in SystemController
- add EditPageSectionNav component for improved navigation in collection edit page refactor: update LayoutContent to use overflow-x-clip for better layout handling fix: enhance EditHeader with data attribute for easier targeting
- update slot names to use unprefixedSlug for consistency in collection handling
- implement client-safe stubs and exports for server-only packages in SDK and frontend
- add base classes for plugin/theme extension in index.ts
- add marketplace interfaces and types for plugins and themes
- Add IconToggleGroup component for customizable toggle options
- Implement core extension system with capability registry
- add forge routes and assistant controller integration
- Refactor admin page components to use AdminPageFooter for consistency
- enhance README with development instructions and script details
- update routing in LayoutContent and AdminPage to use Next.js router, enhance SQLite migration error handling, and improve environment variable management
- add frontend-only docker-compose configuration
- add export/import/reset functionality to PluginSettingsForm and integrate with PluginDetailPage
- **dialect**: apply toSnakeCase for column names in order and where clauses
- enhance PluginSettingsForm with state change handling and export/import functionality
- add resolveRelationValue function to handle relationship field values
- add collection queries and system shortcodes support
- **auth**: add password verification endpoint and controller logic
- enhance TagField component with dynamic placeholder and suggestions label
- add plugin dashboard components and dependency dialog
- enhance plugin management with loading states and not found handling
- add refresh functionality for plugin listing and enhance boolean parsing utility
- Enhance plugin management and settings UI
- update UI components for improved styling and consistency
- implement navigation utilities for path normalization and matching refactor: update Sidebar component to utilize new navigation utilities fix: change default group for NewPermissionPage from Management to Structure refactor: enhance CollectionEditPage layout and improve field rendering logic fix: adjust FieldRenderer component styles for better consistency fix: update Input and Select components to use rounded-xl styling feat: add drag-and-drop functionality to ArrayField component fix: update group names in API settings from system to Settings fix: refine data processing logic in DataProcessorService
- normalize view names and improve layout handling in various components
- remove FieldRenderer, MediaPicker, and PermalinkInput components
- add SystemController, MigrationManager, QueueAdapterFactory, and database dialects for MySQL and SQLite
- refactor and enhance scheduler service
- enhance routing and API handling with auto-detection and normalization improvements
- add routing settings page with permalink structure and homepage target configuration
- implement plugin system with registry and table resolution for enhanced database interactions
- improve content fetching and layout rendering in Home component
- enhance dynamic content fetching and add seed file support for themes and plugins
- enhance GlobalInitializer for browser compatibility and improve theme layout handling in various components
- add theme update checking functionality and enhance theme installation process
- enhance plugin installation process with loading state and optimistic UI updates
- add pluginSettings to various components and enhance media fetching logic
- enhance permalink handling with plugin settings and improve media picker functionality
- refactor getCollectionPrefix function for improved clarity and reuse in generatePreviewUrl
- add pluginSettings parameter to generatePreviewUrl and previewPrefixSettingsKey to Collection interface
- Enhance UI components and improve data handling
- **theme**: add additional external dependencies for theme build process
- **docker**: update docker-compose configuration for improved service networking and environment variable management feat(admin): refactor runtimeModules handling in ClientLayout for better performance feat(marketplace): enhance fetchCatalog method with error handling and logging feat(plugin): extend database method compatibility and improve Redis proxy handling in createPluginContext feat(icons): add Orbit icon to FrameworkIcons for expanded icon library feat(react): optimize PluginsProvider for stability and performance with new stable references
- **database**: add return types to PostgresDatabaseManager methods for improved type safety
- **api**: enhance getEvents method for improved SSE handling and connection stability
- **database**: enhance SQL query construction for dynamic where and orderBy conditions
- update package.json dependencies and enhance tsconfig references for marketplace and scheduler packages
- **types**: add 'group' field type and update Field interface to support nested fields
- **api**: enhance response structure in marketplace route and improve header flushing in SystemController
- **auth**: implement self-healing mechanism for expired tokens in AuthManager
- Implement Webhook Service for event handling and processing
- **cache**: enhance RedisCacheDriver with error handling and connection options
- add plugin settings management API and frontend integration
- enhance plugin build process with detailed logging for UI and backend compilation
- enhance plugin management with settings registration and retrieval functionality
- remove AuthContext export from index.ts to streamline component exports
- consolidate component exports in index.ts and update external dependencies in bin.ts
- integrate new scheduler package and enhance core functionality
- Add ArrayField component for handling array data in forms and update CORS setup for improved configuration
- Update FrameworkIcons with additional icons for enhanced UI representation
- Add Box and Download icons to FrameworkIcons for enhanced UI representation
- Add Terminal icon to FrameworkIcons for enhanced UI representation
- Enhance collection middleware with slug validation and improved error handling
- Refactor API and plugin handling for improved modularity and flexibility
- Enhance plugin management with auto-enable feature, improved error handling, and new API methods
- Enhance API versioning and expand plugin API methods for improved flexibility
- Rename page components for consistency and clarity across the admin app
- Enhance RuntimeService to auto-discover Lucide icons and update IconRegistry for unified access
- Update external module handling in CLI and RuntimeService for improved plugin support
- Enhance theme manager to support runtime module overrides
- Refactor system routes and add new services
- enhance user experience and functionality across various components
- Enhance plugin collection handling and UI components
- Refactor Input and StatCard components for improved styling and error handling
- Enhance plugin installation process with improved logging and state management
- Add translation support in CLI and frontend, enhance PluginContext for default values
- Update package dependencies and improve type safety in CLI and core packages
- Define Registry and RegistryCore interfaces for improved type safety in registry responses
- **cli**: add CLI command for running the Fromcode framework
- Enhance theme management with new methods for fetching, activating, installing, and deleting themes

### Fixed

- revert version number in package.json to 0.1.32
- **api**: use primary-key-aware upsert for collection creates
- **api**: upsert on collections with non-id primary key to prevent duplicate key errors
- **api**: allow setting read-only fields on record creation (POST)
- **frontend**: defeat light theme white bleed in StarterHero — lock html/body to dark, clear inner div backgrounds
- **frontend**: force dark background on StarterHero to defeat light theme overrides
- **frontend**: neutralize default starter branding ([#36](https://github.com/fromcode119/framework/pull/36))
- **deploy**: add docker-compose.yml at repo root for Coolify Public Repository detection ([#33](https://github.com/fromcode119/framework/pull/33))
- **runtime**: bind next production servers to 0.0.0.0 ([#30](https://github.com/fromcode119/framework/pull/30))
- **docker**: require react before ai build ([#29](https://github.com/fromcode119/framework/pull/29))
- **deploy**: add missing ai/mcp/create/plugins package.json to COPY layer ([#24](https://github.com/fromcode119/framework/pull/24))
- **deploy**: split builder into 3 separate RUN steps, reduce heap to 768 MB ([#23](https://github.com/fromcode119/framework/pull/23))
- **deploy**: add shared builder stage to serialize all tsc/next builds ([#22](https://github.com/fromcode119/framework/pull/22))
- **ai**: add index signature to ToolMetadata to satisfy McpToolDefinition ([#21](https://github.com/fromcode119/framework/pull/21))
- **deploy**: remove base-stage tsc -b, let each target compile its own deps ([#15](https://github.com/fromcode119/framework/pull/15))
- **deploy**: use ./node_modules/.bin/tsc -b in Dockerfile base stage (tsc not in shell PATH) ([#14](https://github.com/fromcode119/framework/pull/14))
- **deploy**: pass NEXT_PUBLIC_API_URL build arg per target, fix base stage build, add postgres password default ([#13](https://github.com/fromcode119/framework/pull/13))
- prevent TypeError when ContextHooks data URL module evaluates before bridge
- restore SDK exports in context-runtime-bridge for proper module resolution
- update registerCoreCollection call for _system_record_versions to use collection property
- correct import path for HeadInjection and SSRContext in index.ts
- update API_URL variable in environment files and adjust package.json main entry points
- export parseBoolean from core and complete APIServer.bootstrap() plugin initialization
- update resolveAlias paths in next.config.js for admin and frontend packages
- update import path for routes in next-env.d.ts files
- resolve near 'ilike' syntax error on SQLite by using dialect-aware LIKE operator
- include admin and frontend dependencies in package.json and remove from create script
- resolve duplicate column error in database dialects and ensure core collections are synced
- **admin/frontend**: move tailwindcss/postcss/autoprefixer to dependencies for local execution
- **admin**: remove all TS syntax from icons.tsx and add self-transpilation to next config
- **admin**: move typescript to dependencies and soften icons syntax for better compatibility
- **admin**: fix vitest setup path and improve revert script
- **admin**: restore @/ aliases with webpack resolution fix for consumer apps
- **admin**: relativize all internal aliases for consumer compatibility
- **api**: update tsconfig and jest config for new core shared export
- **core**: remove node-only request-context from shared module and mock async_hooks in browser
- **admin**: move core imports to shared to avoid browser bundle pollution
- explicit shared entry point for core to prevent side-effect leaks to browser
- remove tsconfig extends in admin/frontend to fix runtime compilation
- **create**: include typescript and react types in scaffold to prevent next.js auto-install 404s
- restrict plugin/them search to project root unless in dev mode
- **create**: clarify authentication instructions in scaffolder
- **build**: resolve casing inconsistencies and fix frontend turbopack config
- **build**: use centralized build strategy & fix envPaths reference
- regenerate lock file after @fromcode→@fromcode119 rename; bump CI to Node 22
- display dynamic source unavailable message in TagField component
- update import path for routes type definitions in next-env.d.ts

### Changed

- update plugin logic after uploading
- update media with image optimization
- update import map and jsx
- change seeder path
- update theme seed errors
- updating system settings
- updating theme manager, system store and plugin manager
- updating theme page
- add log sanitaize
- adding COOLIFY_RESOURCE_UUID
- Feature/atlantis branding refresh ([#37](https://github.com/fromcode119/framework/pull/37))
- Feature/atlantis branding refresh ([#35](https://github.com/fromcode119/framework/pull/35))
- Fix/dockerfile split build steps ([#34](https://github.com/fromcode119/framework/pull/34))
- Fix/dockerfile split build steps ([#32](https://github.com/fromcode119/framework/pull/32))
- Fix/dockerfile split build steps ([#31](https://github.com/fromcode119/framework/pull/31))
- Fix/dockerfile split build steps ([#28](https://github.com/fromcode119/framework/pull/28))
- Fix/dockerfile split build steps ([#27](https://github.com/fromcode119/framework/pull/27))
- Fix/dockerfile split build steps ([#26](https://github.com/fromcode119/framework/pull/26))
- Fix/dockerfile split build steps ([#25](https://github.com/fromcode119/framework/pull/25))
- Fix/ai build via api reference ([#18](https://github.com/fromcode119/framework/pull/18))
- Fix/build ai pkg and datetime migration ([#17](https://github.com/fromcode119/framework/pull/17))
- Fix/dockerfile build memory limits ([#16](https://github.com/fromcode119/framework/pull/16))
- Deploy/coolify env simplify ([#12](https://github.com/fromcode119/framework/pull/12))
- Deploy/coolify env simplify ([#11](https://github.com/fromcode119/framework/pull/11))
- Deploy/coolify production ([#10](https://github.com/fromcode119/framework/pull/10))
- Fix/update compose ([#9](https://github.com/fromcode119/framework/pull/9))
- Add Buy Me a Coffee funding option
- Refactor database migrations to use BaseMigration class
- Refactor SDK and Core Dependencies
- Release v2.0.0 - Class-Based Architecture Migration Complete
- Fix schema sync for core collections (0.1.19)
- Make frontend default in scaffolding (0.1.18)
- Synchronize version to 0.1.17 and update bump script
- Add GITHUB_TOKEN to environment variables for package publishing step
- Enhance CI workflows with workflow_dispatch triggers and set LOG_LEVEL for testing; improve import fixer to handle directory paths and provide feedback on fixes
- Add import fixing script and update package.json exports for consistency
- Update workspace references to @fromcode119 in Dockerfile, docker-compose, and vitest config; implement shutdown methods in APIServer, PluginManager, and SchedulerService
- Update workspace references in Docker Compose files to use @fromcode119
- Refactor imports and enhance API server error handling; add API version prefix to tests
- Fix url-generation and media-controller test failures
- Remove duplicate action bar from plugin-settings-form
- Fix plugin-settings-form tests: add usePlugins mock and missing UI elements
- Fix missing @fromcode119/plugins module mapping in API jest config
- Fix plugin-settings-form tests and integration test DATABASE_URL issue
- Rename all PascalCase source files to lowercase for consistent naming
- Fix TypeScript module resolution errors due to case sensitivity on Linux
- Add pending work documentation for upcoming phases and features
- Refactor marketplace plugin and theme types
- Restored Core features: Collection Management UI and Runtime ESM Bridge System. Updated CLI to bundle icons for stability.

## [0.1.1] - 2026-01-28

### Added

- Add GitHub Actions workflow for automatic version tagging and update package version to 0.1.1
- Update package.json for @fromcode/api with dependencies and scripts
- Refactor BackupService and SystemUpdateService to dynamically determine project root for improved path handling
- Exclude hidden git files from update process in moveDir method
- Implement smart update mechanism with file hash comparison
- Refactor dialog components to use Portal for improved accessibility and styling
- Enhance plugin and theme management
- update API endpoint to include versioning in the URL

### Changed

- Refactor code structure for improved readability and maintainability. Adding redis, queue, system settings and maintenance mode
- Init commit with framework

---

<!-- Entries below predate the tagged v0.x releases and were written by hand. -->

## [2.0.0] - 2026-03-08

### 🎉 Major Release: Class-Based Architecture

This release completes the migration to a fully class-based architecture, removing all deprecated function-based patterns. This is a **breaking change** for code still using legacy APIs.

### 💥 BREAKING CHANGES

#### Removed Router Setup Functions
All legacy router setup functions have been removed. Use Router classes instead:

**Removed**:
- `setupAuthRoutes()` → Use `AuthRouter` class
- `setupPluginRoutes()` → Use `PluginRouter` class  
- `setupThemeRoutes()` → Use `ThemeRouter` class
- `setupSystemRoutes()` → Use `SystemRouter` class
- `setupMediaRoutes()` → Use `MediaRouter` class
- `setupCollectionRoutes()` → Use `CollectionRouter` class
- `setupBaseCollectionRoutes()` → Use `BaseCollectionRouter` class

**Migration**:
```typescript
// ❌ OLD (removed in v2.0)
import { setupAuthRoutes } from '@fromcode119/api/routes';
app.use('/auth', setupAuthRoutes(manager, auth));

// ✅ NEW (v2.0+)
import { AuthRouter } from '@fromcode119/api/routes';
const authRouter = new AuthRouter(authController, authManager);
app.use('/auth', authRouter.router);
```

#### Removed Middleware Factories
Middleware factory functions have been removed. Use Middleware classes instead:

**Removed**:
- `createCollectionMiddleware()` → Use `CollectionMiddleware` class

**Migration**:
```typescript
// ❌ OLD (removed in v2.0)
import { createCollectionMiddleware } from '@fromcode119/api/middlewares';
const middleware = createCollectionMiddleware(manager);

// ✅ NEW (v2.0+)
import { CollectionMiddleware } from '@fromcode119/api/middlewares';
const middleware = new CollectionMiddleware(manager);
router.get('/:slug', middleware.middleware(), handler);
```

#### Removed Admin Utility Functions
Loose utility functions have been removed. Use `AdminServices` singleton instead:

**Removed**:
- `formatSize()` → `AdminServices.getInstance().formatter.formatSize()`
- `formatDate()` → `AdminServices.getInstance().formatter.formatDate()`
- `formatCurrency()` → `AdminServices.getInstance().formatter.formatCurrency()`
- `resolveMediaUrl()` → `AdminServices.getInstance().media.resolveMediaUrl()`
- `resolveLabelText()` → `AdminServices.getInstance().localization.resolveLabelText()`
- `capitalize()` → `AdminServices.getInstance().string.capitalize()`
- `normalizeString()` → `AdminServices.getInstance().string.normalize()`
- `getNestedValue()` → `AdminServices.getInstance().validation.getNestedValue()`
- `evaluateCondition()` → `AdminServices.getInstance().validation.evaluateCondition()`

**Migration**:
```typescript
// ❌ OLD (removed in v2.0)
import { formatSize, formatDate, resolveMediaUrl } from '@fromcode119/admin';

const size = formatSize(1024);
const date = formatDate(new Date());
const url = resolveMediaUrl('/path/to/image.jpg');

// ✅ NEW (v2.0+)
import { AdminServices } from '@fromcode119/admin';

const services = AdminServices.getInstance();
const size = services.formatter.formatSize(1024);
const date = services.formatter.formatDate(new Date());
const url = services.media.resolveMediaUrl('/path/to/image.jpg');
```

#### Deleted Files
The following legacy files have been removed from the codebase:

**API Package**:
- `packages/api/src/routes/auth.ts` (duplicate of AuthRouter)
- `packages/api/src/routes/themes.ts` (duplicate of ThemeRouter)
- `packages/api/src/routes/system.ts` (duplicate of SystemRouter)
- `packages/api/src/routes/media.ts` (duplicate of MediaRouter)
- `packages/api/src/routes/collections.ts` (duplicate of CollectionRouter)
- `packages/api/src/middlewares/collection.ts` (duplicate of CollectionMiddleware)

These were legacy duplicates maintained for backward compatibility. All functionality exists in the class-based equivalents.

### ✨ Added

#### AdminServices Singleton
- Centralized access to all admin utilities via `AdminServices.getInstance()`
- Namespaced services: `formatter`, `string`, `media`, `validation`, `localization`  
- Full TypeScript auto-complete support
- Consistent API across all utility functions

#### CoreServices Singleton
- Centralized access to all core services via `CoreServices.getInstance()`
- Services: `collection`, `localization`, `menu`, `content`
- Singleton pattern ensures consistent service instances

### 🔧 Changed

#### Architecture Improvements
- **Router Classes**: All routes now use class-based Router pattern with dependency injection
- **Middleware Classes**: All middleware now extends `BaseMiddleware` with typed `handle()` method
- **Service Singletons**: All utilities consolidated into service classes with singleton access

#### Code Quality
- **175 service tests** passing with 100% success rate (156ms execution)
- **Zero deprecated code** remaining in framework packages
- **150+ lines of deprecated code removed** across 16 files
- **6 duplicate legacy files deleted** (all functionality preserved in classes)

### 📚 Documentation

- Added comprehensive the class-based architecture migration guide with step-by-step examples
- Updated DEPRECATION_AUDIT.md with Phase 8 completion details
- Added JSDoc deprecation notices to all removed functions (in v1.x releases)

### 🐛 Fixed

- Fixed orphaned return statement in `CollectionRouter.ts` after deprecated function removal
- Improved TypeScript types for all Router and Middleware classes
- Standardized error handling across all service classes

### ⚡ Performance

- Reduced `packages/admin/lib/utils.ts` from 154 lines → 27 lines (83% reduction)
- Eliminated duplicate code across 6 legacy files
- Improved bundle size through tree-shaking (unused legacy functions removed)

### 🔒 Security

- No security-related changes in this release
- All security standards maintained from v1.x

### 🧪 Testing

- ✅ 175/175 service tests passing (100% pass rate)
- ✅ LocalizationService: 31 tests  
- ✅ MenuService: 33 tests  
- ✅ ContentService: 48 tests  
- ✅ CoreServices: 23 tests  
- ✅ CollectionService: 40 tests
- Architecture check passes with no new violations

### 📦 Migration Statistics

**Phase 8 Summary** (Complete Deprecation Removal):
- **Files Modified**: 30+ files across framework
- **Files Deleted**: 6 legacy route/middleware files
- **Functions Removed**: 16 deprecated functions (6 router + 1 middleware + 9 admin utilities)
- **Lines Removed**: ~150 lines of deprecated code
- **Tests Passing**: 175/175 (100%)
- **Breaking Changes**: Well-documented with migration paths
- **Plugins Migrated**: 7 plugins

### 🚀 Upgrade Guide

**For Plugin Developers**:
1. Read the class-based architecture migration guide
2. Replace all router setup functions with Router classes
3. Replace all middleware factories with Middleware classes  
4. Replace all loose utilities with `AdminServices.getInstance()`
5. Run tests to verify migrations
6. Update plugin version to v2.0.0 compatibility

**For Theme Developers**:
- No breaking changes for themes in v2.0
- Themes using AdminServices are unaffected

**Estimated Migration Time**:
- Small plugin (1-5 files): 15-30 minutes
- Medium plugin (5-15 files): 1-2 hours  
- Large plugin (15+ files): 2-4 hours

### 📋 Checklist for v2.0 Migration

- [ ] Replace all `setupAuthRoutes()` → `AuthRouter` class
- [ ] Replace all `setupPluginRoutes()` → `PluginRouter` class
- [ ] Replace all `setupThemeRoutes()` → `ThemeRouter` class
- [ ] Replace all `setupSystemRoutes()` → `SystemRouter` class
- [ ] Replace all `setupMediaRoutes()` → `MediaRouter` class
- [ ] Replace all `setupCollectionRoutes()` → `CollectionRouter` class
- [ ] Replace all `createCollectionMiddleware()` → `CollectionMiddleware` class
- [ ] Replace all `formatSize()` → `AdminServices.getInstance().formatter.formatSize()`
- [ ] Replace all `formatDate()` → `AdminServices.getInstance().formatter.formatDate()`
- [ ] Replace all `resolveMediaUrl()` → `AdminServices.getInstance().media.resolveMediaUrl()`
- [ ] Run full test suite
- [ ] Check for TypeScript compilation errors
- [ ] Verify plugin functionality in development

### 🔗 Links

- Migration Guide (removed — see git history)
- Deprecation Audit
- [Contributing & Architecture Rules](./CONTRIBUTING.md)

---

## [1.0.31] - 2026-03-07

### ⚠️ Deprecation Notices (Pre-v2.0)

Added deprecation warnings for all legacy functions scheduled for removal in v2.0:

- Router setup functions deprecated (use Router classes)
- Middleware factory functions deprecated (use Middleware classes)
- Loose utility functions deprecated (use AdminServices/CoreServices)

### Added

- AdminServices singleton for centralized utility access
- CoreServices singleton for centralized service access
- Comprehensive JSDoc deprecation notices
- DEPRECATION_AUDIT.md tracking document

---

## [1.0.0] - 2026-01-15

Initial release of the Fromcode framework.

### Features

- Plugin architecture with hot-reloading
- Theme system with dynamic loading
- The first domain plugins
- Admin dashboard with React + Next.js
- PostgreSQL database with Drizzle ORM
- API server with Express
- Docker-based development environment

---

## Legend

- 💥 Breaking Change
- ✨ New Feature
- 🔧 Changed/Improved
- 🐛 Bug Fix
- ⚡ Performance
- 🔒 Security
- 📚 Documentation
- 🧪 Testing
- 📦 Dependencies
