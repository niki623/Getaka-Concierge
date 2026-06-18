---
title: Getaka Concierge Project Brief
status: draft
created: 2026-06-03
updated: 2026-06-08
source: week2.txt
workflow: bmad-product-brief
---

# Getaka Concierge Project Brief

## Product Summary

Getaka Concierge is an AI-powered inquiry intake and coordination layer for service, sales, and project-based businesses that receive frequent customer messages across channels such as Facebook Messenger, Viber, SMS, phone calls, Instagram, email, and web chat.

The product acts as an AI front desk and operations intake layer. It captures inquiries, classifies the request type, collects missing information through guided interaction, routes the inquiry to the right staff member or workflow, and maintains a lightweight record for tracking, follow-up, and reporting.

## Problem

Many service businesses receive inquiries through disconnected communication channels and manage them manually. Staff often respond through Messenger, Viber, phone calls, spreadsheets, calendars, or physical notebooks. This creates several operational problems:

- Missed or delayed replies can lead to lost appointments, jobs, or sales.
- Inquiry details are not consistently captured.
- Staff must repeatedly ask the same intake questions.
- Owners have limited visibility into inquiry volume, response speed, and conversion patterns.
- Routing depends on manual judgment and may be inconsistent.

For appointment-based, lead-driven, and project-based businesses, response time and handoff clarity directly affect revenue because customers often contact multiple providers and choose whoever replies quickly, captures their needs clearly, and gives the clearest next step.

## Target Customer Segments

### 1. Clinics and Healthcare Service Providers
(dental clinics, aesthetic clinics, veterinary clinics, physical therapy centers, and similar appointment-based providers)
- Common inquiries include service pricing, appointment availability, treatment information, follow-up questions, and rescheduling requests.
- Likely channels include Facebook Messenger, phone calls, SMS, and Viber.
- Delayed responses hurt because customers may contact multiple clinics and book with the first provider that replies. 
- Appointment bookings directly generate revenue, so this segment appears likely to pay for faster intake and better tracking.
- Risks include medical or sensitive inquiries that require human review. The AI must avoid diagnosis, medical advice, or unsupported treatment recommendations.

### 2. Home and Field Service Contractors
(aircon servicing, pest control, plumbing, electrical services, and similar field service teams)
- Common inquiries include service requests, price quotations, availability, location-specific questions, and follow-ups on existing jobs.
- Likely channels include Facebook Messenger, phone calls, and Viber.
- Delayed responses hurt because customers often need immediate service and may contact competitors quickly.
- Booked jobs directly generate revenue, so this segment appears likely to pay for faster response, better intake, and reduced staff workload.
- Risks include workflow complexity. Different services require different intake fields, such as location, property type, urgency, photos, job history, and technician availability.

### 3. Property and Real Estate Teams
(brokers, agencies, property developers, leasing teams, and similar property sales teams)
- Common inquiries include property availability, pricing, financing options, site viewing requests, and follow-up questions.
- Likely channels include Facebook Messenger, Instagram, Viber, and phone calls.
- Delayed responses hurt because qualified leads are valuable and often time-sensitive.
- One converted lead can be worth a large amount, so this segment appears moderately to highly likely to pay for faster intake and better lead tracking.
- Risks include variation in lead qualification processes, property inventory complexity, and the need for accurate availability and pricing data.

### 4. Project-Based Suppliers, Contractors, and Specialty Solution Providers
(commercial kitchen solution providers, equipment suppliers, stainless fabrication teams, fit-out contractors, and specialty project vendors)
- Common inquiries include new project requests, renovation needs, equipment requirements, fabrication requirements, site conditions, quotation requests, timeline questions, installation needs, commissioning, and support requests.
- Likely channels include Facebook Messenger, phone calls, email, Viber, website forms, and referrals from consultants, contractors, procurement teams, or existing customers.
- Delayed responses hurt because project inquiries often involve multiple stakeholders and may move quickly once a customer is comparing providers. Poor intake also creates downstream friction because sales, planning, procurement, fabrication, installation, and support teams may each need different details.
- A single qualified project can be commercially meaningful, so this segment appears likely to pay first for Getaka Concierge if the team has recurring inbound project inquiries, multiple internal handoffs, and enough project value that missed or mishandled opportunities are expensive.
- Risks include complex scoping, long sales cycles, document-heavy coordination, and the need to route inquiries to people with the right technical or commercial judgment.

## Recommended Initial Target Wedge

The starting wedge is Allied Metals.

Allied Metals is a total kitchen solutions company that helps customers move through one connected kitchen path: planning, equipment, stainless fabrication, installation, commissioning, and support.

This is a strong starting wedge because Allied Metals receives project and support inquiries that often need clarification before the right person can follow up. Getaka Concierge can help turn unclear messages into structured inquiry records with the project type, missing details, next owner, and next step.

The MVP should focus on intake, qualification, routing, and status visibility. It should not try to automate kitchen design, quotation, procurement, or technical decisions.

## Buyer, User, and Customer

- Buyer: Allied Metals leadership or operations decision maker responsible for sales, project coordination, and service efficiency.
- Day-to-day user: the staff member handling incoming inquiries and coordinating the next step.
- End customer: restaurant, hotel, institutional, or corporate foodservice customer asking about kitchen planning, equipment, stainless fabrication, installation, commissioning, or support.

## Core MVP Value Proposition

Getaka Concierge helps commercial kitchen solution providers respond faster, capture more project and support inquiries, collect the right requirements earlier, reduce repetitive back-and-forth, and maintain a structured record of customer messages and handoffs without forcing the business to adopt a complex CRM or project management system on day one.

## MVP Anchor Workflow

The first MVP workflow should focus on turning an unclear Allied Metals inquiry into a structured handoff.

1. A customer sends a project or support inquiry.
2. Getaka Concierge captures the message.
3. The AI identifies the inquiry type.
4. The AI extracts known details and flags missing information.
5. The AI recommends the right team, owner, or workflow.
6. Staff can confirm or adjust the route and next step before follow-up.
7. The inquiry status is tracked until the next step is clear.

## MVP Scope

The MVP should support:

- Inquiry capture from simulated or limited messaging channels.
- Classification into project leads, equipment inquiries, stainless fabrication inquiries, installation or commissioning inquiries, after-sales support requests, general inquiries, and human escalation cases.
- Guided collection of missing information.
- Basic routing to staff, category, or workflow.
- Structured inquiry logging.
- Simple reporting on inquiry volume, inquiry types, response speed, and data completion.
- Human escalation for uncertain, sensitive, or high-risk inquiries.

For the initial kitchen-solutions wedge, guided intake should collect:

- Project type: new kitchen, renovation, expansion, equipment-only, fabrication-only, installation, commissioning, support, parts, repair, or maintenance.
- Facility type: restaurant, hotel, institutional kitchen, commissary, corporate foodservice facility, or other commercial kitchen.
- Site and location details.
- Current stage: early planning, design in progress, procurement, construction, installation, turnover, or post-turnover support.
- Equipment needs and known specifications, if available.
- Stainless fabrication needs such as worktables, counters, sinks, hoods, racks, shelving, cabinets, or custom stainless work.
- Timeline, urgency, and target opening or turnover date.
- Available documents or media such as layouts, photos, equipment lists, consultant drawings, or site measurements.
- Stakeholders involved, including owner, operator, consultant, contractor, procurement team, or internal decision maker.
- Contact details and preferred follow-up channel.

## Out of Scope for MVP

- Full production multi-channel integration.
- Payment processing.
- Complete CRM functionality.
- Full project management or construction management functionality.
- Automated kitchen design, engineering, or code compliance decisions.
- Automated quotation, procurement, or inventory commitment without human review.
- Complex AI reasoning.
- Medical advice or diagnosis.
- Advanced analytics.
- Production-level deployment, security hardening, and enterprise compliance.

## Differentiation

Getaka Concierge is not positioned as a generic chatbot. A generic chatbot mainly answers questions. Getaka Concierge focuses on operational intake: capturing inquiries, structuring information, collecting missing details, routing work, escalating risky cases, and reporting on activity.

Current alternatives include forms, shared inboxes, CRM systems, helpdesk tools, and human reception or virtual assistant support. These alternatives can collect information, centralize messages, manage records, or provide human judgment, but they often require manual follow-up, manual routing, heavy setup, or ongoing staffing.

Getaka Concierge should compete by turning messy project and support inquiries into structured, routed, trackable work without forcing the business into a rigid form-first process or a full CRM workflow.

## Early Success Metrics

- Inquiry capture rate: percentage of incoming project and support messages captured and logged.
- Classification accuracy: percentage of inquiries categorized correctly by project, equipment, fabrication, installation, commissioning, support, or escalation type.
- Routing accuracy: percentage routed to the correct staff member, team, or workflow.
- Intake completion rate: percentage of inquiries with enough required information for qualified follow-up.
- Time to qualified project brief: time from first customer message to a usable internal intake record.
- Follow-up speed: AI-assisted response or acknowledgment time compared with manual response time.
- Handoff clarity: staff judgment that the inquiry record contains enough context to continue without restarting the conversation.
- Back-and-forth reduction: decrease in repetitive clarification messages before staff can assess the inquiry.
- Support request traceability: percentage of after-sales support requests with clear issue, product or project context, and next step.
- Reporting usefulness: staff or owner judgment that reports support operational decisions.

## Assumptions

- Commercial kitchen solution providers are a strong initial wedge among project-based suppliers and specialty solution providers.
- Allied Metals-style total kitchen projects create enough intake and handoff complexity for the problem to be painful.
- Sales, project coordination, fabrication, installation, and service teams are willing to use a structured intake dashboard or workflow.
- Inquiry types are varied but repetitive enough to standardize at the intake level.
- The MVP can simulate or partially integrate channels before production integrations exist.
- Facebook Messenger is the likely first real intake channel because it is commonly used by Philippine businesses for customer inquiries, but Allied Metals' actual primary inquiry channels should be verified before implementation.
- Human escalation will be acceptable for technical, commercial, safety-sensitive, unusual, or uncertain inquiries.
- The MVP is intended for demo-level validation before production deployment.

## Open Questions

- Is Facebook Messenger the right first real intake channel for Allied Metals, or do most serious inquiries arrive through another channel such as email, Viber, website form, phone-call notes, or referrals?
- How many project, equipment, fabrication, installation, commissioning, and support inquiries does the target company receive per day or week?
- Which channels generate the most serious commercial kitchen leads today?
- What exact fields are required before a kitchen project inquiry can be qualified, routed, or prepared for quotation?
- Which inquiry types should be separated first: new project, equipment-only, stainless fabrication, installation, commissioning, support, parts, repair, or maintenance?
- Who owns each handoff from inquiry intake to sales, planning, procurement, fabrication, installation, commissioning, and service?
- What documents, photos, drawings, site details, or measurements are commonly needed before staff can assess the inquiry?
- What response-time or intake-completeness improvement would make the product compelling?
- What accuracy threshold is acceptable before staff trust the classification and routing?
- What project value, inquiry volume, or staff workload level is needed before the product is worth paying for?
- Which adjacent project-based segment should be the next backup wedge if commercial kitchen providers validate poorly?
