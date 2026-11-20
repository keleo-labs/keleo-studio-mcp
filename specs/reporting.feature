Feature: Keleo bundle reporting
  As a Studio user
  I want to select a report workflow and ground it in bundle content
  So that I can prepare reports and team briefings from the practice library

  Scenario: Discover reporting skills after installation
    Given a desktop installation with no Keleo authoring checkout
    When the Keleo Reporting plugin loads
    Then the six report skills and four support skills are available
    And the bundled Studio connection is available with its configured backend

  Scenario: Discover report starters through MCP
    Given a prompt-capable client connected to Studio MCP
    When the client lists and retrieves report prompts
    Then each report workflow has a prompt with optional subject and source inputs
    And prompt retrieval fetches no documents and writes no files

  Scenario: Honour a named method
    Given a requested method is available and unambiguous
    When the user asks for a report using that method
    Then the plan uses the requested method without asking the user to select it again

  Scenario: Resolve a practice hint
    Given the user remembers only part of a practice name
    When the user asks for a report
    Then the agent searches the library and explains the match it recommends

  Scenario: Recommend a method from the report goal
    Given the user describes a report and leaves the choice of methods open
    When the agent proposes a report plan
    Then it recommends relevant library context with a reason
    And the user can review the choice without searching the library or running a utility

  Scenario: Prepare a report from published context
    Given a published practice with a baseline and transitive dependencies
    When a user approves a report plan against the selected sources
    Then the workspace records the resolved sources and versions for the run
    And the report and verification results are available in the workspace

  Scenario: Use a local bundle
    Given a user selects a local Keleo bundle for a report
    When the report workflow resolves the selected document
    Then it can read the bundle member without a Studio connection

  Scenario: A required bundle dependency is unresolved
    Given a selected dependency is ambiguous, missing or cyclic
    When the workflow plans the report
    Then it explains the issue before using the affected context to draft the report

  Scenario: Preserve independent report runs
    Given two approved runs use the same Studio bundle
    When each run materialises its selected documents and logs its decisions
    Then each run has independent staged documents and provenance
    And the installed runtime contains no user report state

  Scenario: Prepare a recurring meeting briefing
    Given a configured series and a meeting start with a time zone
    When a user prepares a new meeting instance
    Then its dated directory contains its configuration and context snapshots
    And a repeat preparation preserves the original instance
