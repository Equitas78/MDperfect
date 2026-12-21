---
id: plan-001b
parent: epic-001
kind: feature
title: Headless Validator, Resolver, Gate Runner & MCP Core
status: in_progress
scope:
  allow:
    - harness/**
    - .harness/**
    - README.md
  deny: []
skills:
  - typescript-strict
phases:
  - id: core
    title: Core Engine & Adapters
    gates: [typecheck, unit-tests, path-boundary]
requirements:
  - id: REQ-PORT-01
    category: portability
    statement: "Switching agent profile from frontier to legacy adapts skill layers and gates without editing plan prose"
    verified_by: [unit-tests]
    mandatory: true
---

# Headless Validator, Resolver, Gate Runner & MCP Core

## Architecture
```mermaid
flowchart LR
  Loader[Layered Loader] --> Validator[Schema Validator]
  Validator --> Resolver[Profile Resolver]
  Resolver --> Gates[Gate Runner & Receipts]
  Resolver --> Adapters[Cursor / AGENTS.md / MCP]
```

## Phase: core
- [x] [T1] Implement strict validator with custom_fields, required_sections, DAG cycles, and scope narrowing
- [x] [T2] Implement capability-layered skill resolver and receipt-gated task updater
- [ ] [T3] Wire optional read-only MD Perfect cockpit inspector on top of harness core
