"""Resource and dependency schemas."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Category = Literal[
    "infrastructure", "electricity", "internet", "water", "food",
    "furniture", "equipment", "staff", "mentors", "judges",
    "volunteers", "transportation", "rooms", "emergency",
]
Status = Literal["operational", "standby", "degraded", "failed"]
Priority = Literal["critical", "high", "medium", "low"]
NodeType = Literal["resource", "activity"]


class ResourceBase(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    category: Category = "infrastructure"
    description: str = Field(default="", max_length=1000)
    unit: str = Field(default="unit", max_length=40)
    available_quantity: float = Field(default=0, ge=0, le=1e9)
    required_quantity: float = Field(default=0, ge=0, le=1e9)
    allocated_quantity: float = Field(default=0, ge=0, le=1e9)
    status: Status = "operational"
    priority: Priority = "high"
    location: str = Field(default="", max_length=160)
    is_backup: bool = False
    backup_for: Category | None = None
    notes: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def check_backup(self) -> "ResourceBase":
        if self.is_backup and self.backup_for is None:
            raise ValueError("A backup resource must set backup_for to the category it covers")
        if not self.is_backup:
            self.backup_for = None
        return self


class ResourceCreate(ResourceBase):
    pass


class ResourceUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    category: Category | None = None
    description: str | None = Field(default=None, max_length=1000)
    unit: str | None = Field(default=None, max_length=40)
    available_quantity: float | None = Field(default=None, ge=0, le=1e9)
    required_quantity: float | None = Field(default=None, ge=0, le=1e9)
    allocated_quantity: float | None = Field(default=None, ge=0, le=1e9)
    status: Status | None = None
    priority: Priority | None = None
    location: str | None = Field(default=None, max_length=160)
    is_backup: bool | None = None
    backup_for: Category | None = None
    notes: str | None = Field(default=None, max_length=1000)


class ResourceOut(ResourceBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int


class DependencyCreate(BaseModel):
    source_type: NodeType
    source_id: int = Field(ge=1)
    target_type: NodeType
    target_id: int = Field(ge=1)
    dependency_type: Literal["supports", "requires", "precedes"] = "supports"
    strength: float = Field(default=1.0, ge=0.05, le=1.0)
    note: str = Field(default="", max_length=400)

    @model_validator(mode="after")
    def check_edge(self) -> "DependencyCreate":
        if self.source_type == self.target_type and self.source_id == self.target_id:
            raise ValueError("A node cannot depend on itself")
        if self.source_type == "activity" and self.dependency_type == "supports":
            raise ValueError("Activities can only require resources or precede other activities")
        if self.target_type == "resource" and self.dependency_type == "precedes":
            raise ValueError("A resource cannot be preceded by another node")
        return self


class DependencyOut(DependencyCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    source_name: str = ""
    target_name: str = ""
