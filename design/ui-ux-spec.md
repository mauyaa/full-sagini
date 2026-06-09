# Sagini UI/UX Spec (Web + Android)

This spec translates the provided UI references into an implementable design
system and layout guidance. It is intended for both the web app and Android app
to maintain a consistent brand experience.

## 1) Visual Language

- Soft, friendly, and calm interface with rounded corners.
- Primary visual identity: purple gradient sidebar with white text.
- Content surfaces use light gray cards on a slightly darker gray background.
- Subtle drop shadows for depth; avoid harsh contrast.
- Large headings with clear hierarchy.

## 2) Layout & Structure

### Global Layout

- Left sidebar navigation (fixed, 100% height).
- Main content area with large title and card-based sections.
- Use generous padding and spacing to feel uncluttered.

### Sidebar

- Width: 240px (desktop), collapsed to icons on narrow screens.
- Gradient background and rounded outer corners.
- Navigation items: icon + label.
- Active item: pill highlight with lighter purple background.

### Cards

- Large rounded cards (16-24px radius).
- Soft shadow, no borders.
- Internal padding: 24-32px.
- Section headers inside cards are bold and medium size.

## 3) Typography

- Primary font: "Poppins", fallback: "Inter", "Segoe UI", sans-serif.
- H1: 36-40px, weight 700.
- H2: 22-24px, weight 600.
- Body: 14-16px, weight 400-500.
- Labels: 12-13px, weight 500.

## 4) Color Palette

- Primary 900: #24103B
- Primary 700: #3B1C7A
- Primary 500: #5D2EAE
- Primary 300: #7F4BE0
- Primary 200: #A58BEA
- Neutral 900: #1E1B24
- Neutral 700: #4E4A57
- Neutral 500: #7A7584
- Neutral 200: #D9D7DD
- Neutral 100: #EAE8EE
- White: #FFFFFF

### Gradient

- Sidebar gradient: #24103B -> #5D2EAE -> #7F4BE0

## 5) Elevation & Shadow

- Card shadow: 0 12px 32px rgba(25, 22, 30, 0.15)
- Sidebar shadow: 0 10px 24px rgba(25, 22, 30, 0.2)
- Input shadow: 0 6px 16px rgba(25, 22, 30, 0.12)

## 6) Spacing & Radius

- Spacing scale: 4, 8, 12, 16, 24, 32, 48.
- Radius scale: 12, 16, 24, 32.
- Sidebar outer radius: 28-32.
- Card radius: 20-24.
- Input radius: 16-18.

## 7) Core Screens (from references)

### A) User Profile

- Title: "User Profile".
- Two cards: "Account Details" and "Personal Details".
- Each card contains rounded list rows with light shadow.
- Right-aligned chevrons for rows with deeper details.

### B) Lesson Plan View

- Title: "Grade 3 Science & Technology" with subtitle "Life Cycles of Plants".
- Layout with two columns of content:
  - Left: Learning Objectives, Materials Needed.
  - Right: Learning Activities.
- Primary action: Print icon button aligned top-right.

### C) Home / Create New Lesson Plan

- Title: "Welcome back, [Name]".
- Form card with inputs for Grade, Subject, Topic, Subtopic.
- Subject dropdown appears as a light gray overlay panel.
- Primary action: "Generate" button (rounded, soft purple).

## 8) Interaction Notes

- Hover and focus states: slightly brighter surface or subtle border glow.
- Inputs: inset shadow and subtle border for clarity.
- Buttons: gradient or solid primary background, white text.

## 9) Accessibility

- Maintain 4.5:1 contrast for body text.
- Ensure focus outlines for keyboard navigation.
- Use minimum 44px touch targets for Android.

## 10) Responsive Behavior

- Under 1024px: Sidebar collapses to icons only.
- Under 768px: Cards stack vertically; margins increase for readability.
