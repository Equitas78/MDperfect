---
id: epic-001
kind: epic
title: Portable Agent Harness Architecture
status: in_progress
scope:
  allow:
    - harness/**
    - .harness/**
    - README.md
  deny:
    - src/components/**
skills:
  - typescript-strict
subplans:
  - id: plan-001a
    path: plans/001a-schema-spike.md
    kind: spike
    depends_on: []
  - id: plan-001b
    path: plans/001b-resolver-feature.md
    kind: feature
    depends_on: [plan-001a]
requirements:
  - id: REQ-ARCH-01
    category: architecture
    statement: "Harness core must remain headless with zero React, Vite, or IDE dependencies"
    verified_by: [typecheck, unit-tests]
    mandatory: true
ext:
  owner: Core Architecture
---

# Portable Agent Harness Architecture

## Goal
Establish a standalone, repo-native `.harness/` specification and headless engine that adapts plans, skills, and executable guardrails across coding agents (`frontier`, `standard`, `legacy`) without patching MD Perfect or locking into any single IDE.

## Architecture
```mermaid
flowchart LR
  Spec[.harness/ Plans, Skills, Types, Gates, Profiles] --> Core[Headless Harness Core]
  Core --> MCP[MCP Server]
  Core --> Sync[Adapter Sync: Cursor / AGENTS.md / CLAUDE.md]
  Core -.-> Cockpit[MD Perfect Visual Cockpit]
```
