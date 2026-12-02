# Aeris · Case study

**A web application for small air conditioning maintenance companies.**
Status: version V0 works on a local machine with made-up data. Development is paused.
[Versión en español](caso-de-estudio.md) · [Project README, in Spanish](../../README.md)

The linked technical documents are written in Spanish.

## Context and problem

Aeris is designed for small air conditioning (HVAC) maintenance companies in Spain with 3 to 20
technicians. The starting point: information about a job is spread across paper job sheets, WhatsApp
messages and Excel spreadsheets. It is hard to know what was done, by whom and when, and preparing
the customer report takes manual work.

The idea is to manage each visit in one place: the office plans it, the technician completes it on a
phone, the customer signs and a manager approves it.

Planned validation is limited to one experienced HVAC technician. **There is no market validation
yet.**

## My role

I was responsible for **the product, the technical decisions, review and testing**. **AI agents
wrote the code under my direction.** How I worked:

- I reviewed plans before approving them.
- For application logic, tests came first.
- I made the commits myself.
- The main technical decisions were written down as
  [architecture decision records (ADRs)](../adr/README.md).

## What I built in V0

V0 takes a job from start to finish. Each job is a **work order**:

1. A manager creates it, assigns a technician and sets a date.
2. The technician opens it on a phone and starts the visit.
3. They complete the checklist, readings and photos.
4. The customer signs on the phone (a simple electronic signature; a lawyer still needs to review
   its legal value).
5. The manager approves it or asks for a correction.
6. On approval, Aeris creates a PDF intervention report.

Several companies can share the application, and each one sees only its own data. The interface is
available in Spanish and English; the PDF is in Spanish only for now.

## What I left out, and why

The full minimum product focuses on work orders, mobile use, checklists, job evidence, signature and
report. It is not meant to be a complete maintenance management system. This is why it excludes,
among other things, invoicing, stock control, AI, native apps and a customer portal.

V0 is an even smaller slice:

| Not in V0 | Status and reason |
|---|---|
| Offline use | I tested it separately, in a prototype. V0 needs a connection; offline use comes to the application later |
| User management | Users are created with development scripts |
| More checklist templates | There is only one: preventive maintenance for split units (wall-mounted and cassette) |
| Refrigerant and fluorinated gases | On the roadmap |
| Sending the report by email | Sending was tested in a prototype, with a local test inbox |
| Background PDF creation | V0 creates the PDF on approval. Background processing is postponed to a later stage ([ADR 0011](../adr/0011-informe-pdf-al-aprobar.md)) |
| Production release | The data protection (GDPR) review and the choice of hosting are still pending |

**Common reason:** I chose to complete one full journey, from work order to PDF,
before adding more features. Offline use and refrigerant were left out of V0 because they were the
pieces with the most effort and risk. I had validated the offline risk earlier with a prototype.

## Three technical decisions

### 1. The database keeps companies apart ([ADR 0001](../adr/0001-aislamiento-rls.md))

**Decision:** use a PostgreSQL feature (Row-Level Security, RLS) that filters rows for each company.
The company is taken from the session, never from what the browser sends.
**Why:** if only the application did the filtering, one oversight could expose another company's
data. With no company identified, nothing is visible.
**Cost:** every new API feature needs its own isolation test.

### 2. Opaque sessions ([ADR 0004](../adr/0004-autenticacion.md), point 1)

**Decision:** the cookie holds a random code with no user data; the database stores only its
fingerprint (hash). It expires at 23:59, Madrid time. It replaced a design with two tokens (JWT and
refresh).
**Why:** roles and user status are read on every request, so deactivating a user or changing a role
takes effect immediately. It also removes the token signing key and its rotation. According to the
field technician, a daily session fits the working day.
**Status:** the ADR is partly accepted. What V0 uses is accepted; the points marked
[PARA CONFIRMAR EN E1] ("to be confirmed in E1") are still open.

### 3. The PDF is created on approval ([ADR 0011](../adr/0011-informe-pdf-al-aprobar.md))

**Decision:** in V0, approving a job and creating its report are a single operation.
**Why:** V0 needs the final report for every approved work order. The status change, the report
record and the audit entry are saved together; if anything fails before they are confirmed, the work
order does not change.
**Cost:** the manager waits while the report is created, and a failure to create or store the PDF
blocks approval. One rare, unresolved case is documented: if the connection drops just as the change
is confirmed, a work order may be approved without its PDF.

## Risks I tested first with prototypes

### Offline work and photos

Results from the [offline prototype](../../prototypes/pwa-offline/README.md), with made-up data:

| Test (31/10/2026) | Android | iPad |
|---|---|---|
| Size of each photo, before and after compression | 1.8–2.9 MB → 105–238 KB | 2.3–3.0 MB → 262–326 KB |
| Items waiting to be sent while offline → after reconnecting | 7 → 0 | 5 → 0 |
| Duplicates | 0 | 0 |

- On 29/10/2026, on two Android devices, the queue survived a forced app closure. The same was
  checked on an iPad on 31/10/2026.
- **A useful finding:** during compression, Safari added metadata to photos (no location or date).
  This was fixed, and the new iPad test came out clean (2 out of 2).
- **Limits:** the server was simulated, a real iPhone has not been tested, and data retention over
  several days was not measured. Some iPad photos exceeded the target of about 300 KB.

### PDF reports with many photos

The [PDF prototype](../../prototypes/pdf-weasyprint/README.md) created a 20-photo report in 1.08 s
at about 6 MB, and a 40-photo report in 1.33 s at about 12 MB. These results suggest that **the risk
is file size for email, more than speed**. The test used synthetic photos on a powerful development
computer.

## Measurable results

| What | Figure | Where to check |
|---|---|---|
| API tests | 1870; last full run (30/11/2026): 1869 passed and 1 skipped | [README](../../README.md#calidad) |
| Web tests | 1522 passed on 30/11/2026 (1365 and 157) | `pnpm --filter @aeris/web test` |
| Continuous integration (CI) | Three jobs: web, API and API client | [`ci.yml`](../../.github/workflows/ci.yml) |
| Secret scanning | Local history scan with gitleaks 8.28.0 (29/11/2026): no findings. One false positive is excluded. It is not part of CI | [README](../../README.md#seguridad) and [`.gitleaksignore`](../../.gitleaksignore) |

The skipped API test needs a file storage test to be switched on. These figures are not the same as
an external security audit.

## What I would do next

1. User management: sign-up, invitations, roles and deactivation.
2. Full offline mode.
3. Refrigerant and fluorinated gases.
4. Background PDF creation.

This is the planned order if development resumes, with no dates.

## Beyond the code

Aeris was also a cross-disciplinary project. Besides the application, I planned and built its
simulated launch for the course "Applied AI for business" (in Spanish, «IA aplicada a la empresa»)
run by Ingeus. It taught me to plan my time across very different areas, several of them new to me:
web, email marketing, automation, chatbot and social media.

**This is a simulation.** No real companies signed up and there are no acquisition metrics, and I
do not present Aeris as a product on sale.

### The plan

Launch of a "Founding Group" of 7 places, with a funnel in three phases: attract (2–15 Nov), warm up
(16–26 Nov) and sell (27 Nov–3 Dec).

### Commercial website (Lovable)

Published on 8 Nov with Lovable, with double opt-in through MailerLite:
[aerisapp.lovable.app/es](https://aerisapp.lovable.app/es) (in Spanish). The screenshot shows the
site during the simulated launch, with an opening date of 30 Nov, which has already passed.

<img src="capturas/negocio/web-squeeze.png" width="420"
alt="Aeris commercial website on Lovable during the simulated launch">

### Emails (MailerLite)

An automated welcome sequence, with waits between messages and branches by group (early birds,
general list and late sign-ups), plus the warm-up and sales emails. There are four automations in
total. The analytics are blurred on purpose. The emails are in Spanish.

<table>
  <tr>
    <td valign="top" width="40%"><img src="capturas/negocio/email-mailerlite-flujo-bienvenida.png"
      alt="Welcome sequence in MailerLite"></td>
    <td valign="top" width="60%"><img src="capturas/negocio/email-mailerlite-automatizaciones.png"
      alt="The four MailerLite automations"></td>
  </tr>
</table>

### Automation (Make)

A Make scenario saves every "I want my place" request that arrives in Gmail as a row in Google
Sheets. I tested it and it was active.

<img src="capturas/negocio/automatizacion-make-solicitudes.png" width="560"
alt="Make scenario: from Gmail to a Google Sheets row">

### Chatbot (Tidio and Lyro)

The chatbot on the website is Tidio's, with Lyro, its AI agent. A flow invites people reading the
page to ask questions. Lyro answers from a knowledge base of 27 sources (questions and answers
loaded by hand and by CSV, plus website pages) and from behaviour instructions: who it is, how it
speaks and what it passes on to the team's email. I tested it in a conversation with the course
teacher: it answered about the free trial and GDPR, and handed over to a person when needed. The
chatbot works in Spanish.

<table>
  <tr>
    <td valign="top" width="25%"><img src="capturas/negocio/chatbot-tidio-web.png"
      alt="Tidio chatbot open on the website"></td>
    <td valign="top" width="75%"><img src="capturas/negocio/chatbot-tidio-flujo.png"
      alt="Tidio flow that invites page readers to ask questions"></td>
  </tr>
  <tr>
    <td valign="top" colspan="2"><img src="capturas/negocio/chatbot-lyro-orientacion.png"
      width="640" alt="Lyro behaviour instructions"></td>
  </tr>
  <tr>
    <td valign="top" colspan="2"><img src="capturas/negocio/chatbot-lyro-fuentes.png"
      width="640" alt="Lyro knowledge base"></td>
  </tr>
</table>

Test conversation with the course teacher. The email shown is the website's public contact.

<img src="capturas/negocio/chatbot-lyro-conversacion.png" width="360"
alt="Test conversation with Lyro: free trial, GDPR and handover to a person">

### Social media

- **Instagram** (@aeris.hvac.app, private account, so no link): 11 feed posts (reels and carousels)
  between 11 Nov and 25 Nov, and 15 stories (polls, question boxes and countdowns). I used pixel art
  for field situations and real prototype screenshots for the product.
- **LinkedIn:** pieces prepared for LinkedIn (carousels, an article and posts). They were created and
  tested but not published, because it is a fictional project.

<table>
  <tr>
    <td valign="top" width="30%"><img src="capturas/negocio/redes-instagram-feed.png"
      alt="Aeris Instagram feed"></td>
    <td valign="top" width="30%"><img src="capturas/negocio/redes-linkedin-carrusel.png"
      alt="Cover of a carousel prepared for LinkedIn"></td>
    <td valign="top" width="40%"><img src="capturas/negocio/redes-linkedin-articulo.png"
      alt="Cover of an article prepared for LinkedIn"></td>
  </tr>
</table>

### What was achieved from the plan

| Area | Done |
|---|---|
| Website | Published on 8 Nov on Lovable, with double opt-in through MailerLite |
| Emails | Automated welcome sequence and warm-up and sales emails in MailerLite |
| Automation | Make: from Gmail requests to Google Sheets, tested and active |
| Chatbot | Tidio with Lyro, trained with a bank of questions and answers for the launch |
| Instagram | 11 feed posts and 15 stories, from 11 Nov to 25 Nov |
| LinkedIn | Pieces prepared, not published |

By 25 Nov, 10 of the 20 tasks in the launch plan were done. Final result (26 Nov–3 Dec):
**[TO BE COMPLETED]**.

There are no real acquisition metrics, because it was a simulation.
