"""Formal AI evaluation suite for the agent service.

The suite drives the real agent functions with the deterministic
:class:`~agent_service.providers.llm.MockProvider` and produces a metric report
in ``evaluation.runner``. See the package README for what each metric means and
for the honest limitations of evaluating a mock provider.
"""
