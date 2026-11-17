"""Shared Pydantic base models for the agent service HTTP + LLM contracts.

The NestJS backend consumes this service, so JSON payloads use camelCase keys
(the TypeScript convention). Python fields stay snake_case; aliases translate.
"""

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    """Base model: camelCase JSON aliases, snake_case Python attribute names."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)
