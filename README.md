# MotoHub AI — by Meesam

An AI-powered motorcycle showroom assistant and booking management platform that connects customer interactions with automated showroom operations, while keeping final booking decisions under human control.

**Live Demo:** [motohub-ai-by-meesam.ai.studio](https://motohub-ai-by-meesam.ai.studio/)

## Overview

MotoHub AI helps customers explore motorcycles, ask showroom-related questions, estimate installments, and request test rides. It connects an AI-powered web interface to n8n workflows that manage inventory, bookings, calendar availability, and email notifications.

Showroom staff can review pending requests through a separate admin dashboard and approve or reject them.

## Key Features

### Customer Portal

- Browse motorcycles, prices, engine specifications, and available stock.
- Compare motorcycles and estimate monthly installments.
- Chat with an AI showroom assistant.
- Ask questions about showroom policies through retrieval-augmented generation (RAG).
- Request test rides with calendar availability checks and explicit customer confirmation.
- Receive booking IDs and acknowledgement emails after successful submission.

### Admin Dashboard

- View live booking records from Google Sheets.
- Review pending test ride requests in the Approval Center.
- Approve or reject eligible requests.
- Track booking and approval statuses.
- Use a separate authenticated admin workflow rather than exposing administrative actions through the public chatbot.

### Automation

- AI agent integration using n8n and Model Context Protocol (MCP).
- Google Sheets for inventory and booking records.
- Google Calendar for test ride scheduling.
- Gmail for booking acknowledgement and confirmation notifications.
- Human-in-the-loop approval before final test ride confirmation.

## Technology Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Tailwind CSS |
| Website development | Google AI Studio |
| Backend automation | n8n, webhooks |
| AI integration | AI agent, MCP, OpenAI, RAG |
| Data storage | Google Sheets |
| Scheduling | Google Calendar |
| Notifications | Gmail |

## System Architecture

```mermaid
flowchart TD
    C[Customer website] --> W[Public n8n webhook]
    W --> A[AI Agent]
    A --> M[MCP tools]
    M --> S[(Google Sheets)]
    M --> R[Knowledge base / RAG]
    M --> G[Google Calendar]
    M --> E[Gmail]
    D[Admin dashboard] --> B[Authenticated admin API]
    B --> S
    S --> H[Booking approval workflow]
    H --> G
    H --> E
```

## Booking Lifecycle

1. The customer selects a motorcycle and a preferred test ride slot.
2. The assistant checks availability and asks for confirmation.
3. The booking is recorded in Google Sheets with a pending status.
4. The customer receives an acknowledgement email.
5. An authorized staff member reviews the request.
6. For an approved test ride, the scheduling workflow checks calendar availability, creates the event if available, updates the booking status, and sends a confirmation email.

Submitting a request does not automatically guarantee a confirmed reservation.

## Getting Started

### 1. Clone the repository

```bash
git clone <your-repository-url>
cd <your-repository-folder>
npm install
```

For local development, use the scripts defined in the project's `package.json` (for example, `npm run dev` if that script exists).

### 2. Configure n8n

- Set up the public chat webhook and MCP tools.
- Connect the inventory and bookings sheets.
- Configure Google Calendar and Gmail credentials.
- Configure the booking approval workflow.
- Set up separate authenticated admin booking and decision webhooks.
- Publish the required workflows and use their production webhook URLs.

### 3. Configure application secrets

Configure the required webhook URLs and credentials in the application's server-side environment or Google AI Studio secrets settings. The following are illustrative configuration names; use the exact names expected by your application's code.

```dotenv
N8N_WEBHOOK_URL=<public-chat-webhook-url>
N8N_WEBHOOK_KEY=<public-webhook-secret>
N8N_ADMIN_BOOKINGS_URL=<admin-bookings-webhook-url>
N8N_ADMIN_DECISION_URL=<admin-decision-webhook-url>
N8N_ADMIN_KEY=<admin-webhook-secret>
ADMIN_PASSWORD=<strong-admin-password>
```

Never commit real API keys, passwords, private webhook credentials, or customer records to GitHub. Do not expose admin credentials in browser code or public environment variables.

## Project Status

MotoHub AI is a demonstration project. Customer booking submission, Google Sheets recording, and email acknowledgement have been tested. Calendar-based approval has also been tested previously through the approval workflow.

The admin interface has been configured for live booking review; complete end-to-end testing of all approval, rejection, authentication, and failure scenarios is recommended before real-world use.

Inventory and pricing are intended as sample showroom data and should not be treated as official dealer quotations. Installment calculations are estimates, not financing offers.

## Author

**Muhammad Meesam Baloch**  
Computer Science student | Full-Stack Development & AI Automation

Built as a practical project to explore AI agents, MCP integration, workflow automation, and human-in-the-loop business processes.
