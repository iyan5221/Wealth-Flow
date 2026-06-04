from pydantic import BaseModel, Field
from typing import Optional, List, Dict

# --- User Schemas ---
class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, pattern=r"^[a-zA-Z0-9_-]+$")
    password: str = Field(..., min_length=6, max_length=100)

class UserLogin(BaseModel):
    username: str
    password: str

class UserResponse(BaseModel):
    id: int
    username: str

    class Config:
        from_attributes = True

# --- Transaction Schemas ---
class TransactionBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    amount: float = Field(..., gt=0, description="Amount must be positive")
    type: str = Field(..., description="Must be 'income', 'expense', or 'savings'")
    category: str = Field(..., min_length=1)
    date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$", description="Date must be YYYY-MM-DD")
    description: Optional[str] = None

class TransactionCreate(TransactionBase):
    pass

class TransactionUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=100)
    amount: Optional[float] = Field(None, gt=0)
    type: Optional[str] = None
    category: Optional[str] = None
    date: Optional[str] = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    description: Optional[str] = None

class TransactionResponse(TransactionBase):
    id: int
    user_id: int

    class Config:
        from_attributes = True

# --- Analytics Schemas ---
class CategorySummary(BaseModel):
    category: str
    amount: float
    percentage: float

class StatsResponse(BaseModel):
    total_balance: float
    total_income: float
    total_expenses: float
    total_savings: float
    savings_rate: float  # Percentage
    expense_by_category: List[CategorySummary]
    income_by_category: List[CategorySummary]
    monthly_trend: Dict[str, Dict[str, float]] # e.g. {"2026-06": {"income": 5000, "expense": 2000, "savings": 500}}
