---
id: plan-001a
parent: epic-001
kind: spike
title: Extensible Harness Schema Design
status: verified
scope:
  allow:
    - harness/SCHEMA.md
    - .harness/**
  deny: []
skills: []
phases:
  - id: design
    title: Schema & Extensibility Design
    gates: [path-boundary]
ext:
  timebox_hours: 2
---

# Extensible Harness Schema Design

## Findings
- Flat plan schemas break down when mixing heterogeneous work types (`epic`, `spike`, `bugfix`, `migration`, `feature`).
- Embedding model-specific `[!GUARDRAIL legacy]` blocks inside plans clutters timeless specs; slicing skills into capability layers (`invariants`, `guidance`, `scaffolding`) solves old-vs-new agent adaptation cleanly.
- Executable gates (`command`, `path_boundary`, `diff_budget`, `human_approval`, and JSON `custom`) enforce real guardrails that agents cannot ignore.

## Recommendation
Adopt `schema_version: 1` with `.harness/types/*.yaml`, subplan DAGs with strict scope narrowing, traceable `requirements[]`, and a `~/.harness` -> `.harness` layered loader.

## Phase: design
- [x] [T1] Define core v1 manifest, plan type registry, and skill layering contracts
- [x] [T2] Define JSON Gate Protocol and receipt-enforced task completion flow
