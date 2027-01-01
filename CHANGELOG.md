# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.0.1] - 2027-01-01

### Added
- Baseline documentation: requirements specification (`docs/requirements.md`), technical research & ADR-001 ~ ADR-008 (`docs/tech-stack-and-architecture.md`), and development workflow & milestone roadmap (`docs/development-and-roadmap.md`).
- Monorepo workspace structure separating pure TypeScript core (`packages/core`) from the static web shell (`apps/web`).
- Fixed 5-aspect-ratio `CanvasPreset` system (`3:4`, `4:5`, `1:1`, `9:16`, `4:3`) with `1×` logical coordinates and `2×` (standard) / `3×` (HD) export sizing.
- Declarative `TemplateSchema` v1 contract (including foreground image `fit`/`objectPosition`/`borderRadius`/`margin` and decoupled vector `PaperPatternSpec` for ruled-horizontal, ruled-vertical, square-grid, and dot-grid notebook styles), `PageRenderIR` rendering command model, `FontMeasurer` interface with deterministic `MockFontMeasurer`, and strict runtime `validateTemplateSchema` validator enforcing ADR constraints.
- Unit tests (Vitest with coverage), CLI schema verification script, and minimal static web verification shell.
- Open-source governance files (`NOTICE`, `THIRD_PARTY_LICENSES.md`, PR template), automated dependency license audit, and GitHub Actions CI & Release workflows.
