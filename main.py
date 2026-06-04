from fastapi import FastAPI, Depends, HTTPException, Query, status, Request, Response
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from typing import List, Optional
import os
import bcrypt
import jwt
from datetime import datetime, timedelta

from database import engine, Base, get_db
import models
import schemas

# Create database tables if they do not exist
Base.metadata.create_all(bind=engine)

app = FastAPI(title="WealthFlow Secure API", version="2.0.0")

# --- AUTHENTICATION CONFIGURATION ---
SECRET_KEY = "wealthflow_super_secret_session_key_2026_secured"
ALGORITHM = "HS256"
COOKIE_NAME = "wealthflow_session"

# --- SECURITY UTILITIES ---
def hash_password(password: str) -> str:
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode('utf-8'), salt)
    return hashed.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode('utf-8'), hashed_password.encode('utf-8'))
    except Exception:
        return False

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=60)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

# --- AUTHENTICATION DEPENDENCY ---
def get_current_user(request: Request, db: Session = Depends(get_db)) -> models.User:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or not logged in"
        )
    
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        username: str = payload.get("sub")
        if username is None:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid session identity"
            )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session corrupted or invalid"
        )
        
    user = db.query(models.User).filter(models.User.username == username).first()
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User no longer exists"
        )
    return user

# --- AUTHENTICATION ENDPOINTS ---

@app.post("/api/auth/register", response_model=schemas.UserResponse, status_code=status.HTTP_201_CREATED)
def register(user_data: schemas.UserCreate, db: Session = Depends(get_db)):
    # Check if username exists
    existing_user = db.query(models.User).filter(models.User.username == user_data.username).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already registered"
        )
        
    hashed_pwd = hash_password(user_data.password)
    db_user = models.User(username=user_data.username, hashed_password=hashed_pwd)
    
    db.add(db_user)
    db.commit()
    db.refresh(db_user)
    return db_user

@app.post("/api/auth/login")
def login(credentials: schemas.UserLogin, response: Response, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == credentials.username).first()
    if not user or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password"
        )
        
    access_token = create_access_token(data={"sub": user.username})
    
    # Set HTTPOnly Secure-ready Cookie. 
    # httponly=True makes it invisible to browser scripts (inspect console document.cookie queries)
    # secure=False is fine for local HTTP, but can be set to True on production HTTPS
    response.set_cookie(
        key=COOKIE_NAME,
        value=access_token,
        httponly=True,
        max_age=3600,
        expires=3600,
        samesite="lax",
        secure=False
    )
    
    return {"message": "Login successful", "username": user.username}

@app.post("/api/auth/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME)
    return {"message": "Logout successful"}

@app.get("/api/auth/me", response_model=schemas.UserResponse)
def get_me(current_user: models.User = Depends(get_current_user)):
    return current_user

# --- TRANSACTION CRUD ENDPOINTS (SECURED) ---

@app.post("/api/transactions", response_model=schemas.TransactionResponse, status_code=status.HTTP_201_CREATED)
def create_transaction(
    transaction: schemas.TransactionCreate, 
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Compute current balance for user
    transactions = db.query(models.Transaction).filter(models.Transaction.user_id == current_user.id).all()
    total_income = sum(t.amount for t in transactions if t.type == "income")
    total_expenses = sum(t.amount for t in transactions if t.type == "expense")
    total_savings = sum(t.amount for t in transactions if t.type == "savings")
    current_balance = total_income - total_expenses - total_savings
    # Prevent expense that would cause negative balance
    if transaction.type == "expense" and transaction.amount > current_balance:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Insufficient balance for this expense"
        )
    db_transaction = models.Transaction(
        **transaction.model_dump(),
        user_id=current_user.id  # Link transaction to logged-in user
    )
    db.add(db_transaction)
    db.commit()
    db.refresh(db_transaction)
    return db_transaction

@app.get("/api/transactions", response_model=List[schemas.TransactionResponse])
def read_transactions(
    search: Optional[str] = None,
    type: Optional[str] = None,
    category: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Only query transactions belonging to the current user
    query = db.query(models.Transaction).filter(models.Transaction.user_id == current_user.id)
    
    if type:
        query = query.filter(models.Transaction.type == type)
    if category:
        query = query.filter(models.Transaction.category == category)
    if start_date:
        query = query.filter(models.Transaction.date >= start_date)
    if end_date:
        query = query.filter(models.Transaction.date <= end_date)
    if search:
        query = query.filter(
            (models.Transaction.title.ilike(f"%{search}%")) | 
            (models.Transaction.description.ilike(f"%{search}%"))
        )
        
    return query.order_by(models.Transaction.date.desc(), models.Transaction.id.desc()).all()

@app.get("/api/transactions/{transaction_id}", response_model=schemas.TransactionResponse)
def read_transaction(
    transaction_id: int, 
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Enforce ownership check
    db_transaction = db.query(models.Transaction).filter(
        models.Transaction.id == transaction_id,
        models.Transaction.user_id == current_user.id
    ).first()
    if not db_transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return db_transaction

@app.put("/api/transactions/{transaction_id}", response_model=schemas.TransactionResponse)
def update_transaction(
    transaction_id: int, 
    transaction_update: schemas.TransactionUpdate, 
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Enforce ownership check
    db_transaction = db.query(models.Transaction).filter(
        models.Transaction.id == transaction_id,
        models.Transaction.user_id == current_user.id
    ).first()
    if not db_transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")
        
    update_data = transaction_update.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_transaction, key, value)
        
    db.commit()
    db.refresh(db_transaction)
    return db_transaction

@app.delete("/api/transactions/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(
    transaction_id: int, 
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Enforce ownership check
    db_transaction = db.query(models.Transaction).filter(
        models.Transaction.id == transaction_id,
        models.Transaction.user_id == current_user.id
    ).first()
    if not db_transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")
    db.delete(db_transaction)
    db.commit()
    return None

@app.get("/api/stats", response_model=schemas.StatsResponse)
def get_stats(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Only calculate stats for the logged-in user's transactions
    transactions = db.query(models.Transaction).filter(models.Transaction.user_id == current_user.id).all()
    
    total_income = sum(t.amount for t in transactions if t.type == "income")
    total_expenses = sum(t.amount for t in transactions if t.type == "expense")
    total_savings = sum(t.amount for t in transactions if t.type == "savings")
    
    total_balance = total_income - total_expenses - total_savings
    savings_rate = (total_savings / total_income * 100) if total_income > 0 else 0.0
    
    expense_cats = {}
    income_cats = {}
    for t in transactions:
        if t.type == "expense":
            expense_cats[t.category] = expense_cats.get(t.category, 0.0) + t.amount
        elif t.type == "income":
            income_cats[t.category] = income_cats.get(t.category, 0.0) + t.amount

    expense_by_category = [
        schemas.CategorySummary(
            category=cat, 
            amount=amt, 
            percentage=(amt / total_expenses * 100) if total_expenses > 0 else 0.0
        )
        for cat, amt in expense_cats.items()
    ]
    expense_by_category.sort(key=lambda x: x.amount, reverse=True)

    income_by_category = [
        schemas.CategorySummary(
            category=cat, 
            amount=amt, 
            percentage=(amt / total_income * 100) if total_income > 0 else 0.0
        )
        for cat, amt in income_cats.items()
    ]
    income_by_category.sort(key=lambda x: x.amount, reverse=True)
    
    monthly = {}
    for t in transactions:
        month_key = t.date[:7]
        if month_key not in monthly:
            monthly[month_key] = {"income": 0.0, "expense": 0.0, "savings": 0.0}
        
        if t.type in ["income", "expense", "savings"]:
            monthly[month_key][t.type] += t.amount
            
    sorted_monthly = dict(sorted(monthly.items()))
    
    return schemas.StatsResponse(
        total_balance=total_balance,
        total_income=total_income,
        total_expenses=total_expenses,
        total_savings=total_savings,
        savings_rate=savings_rate,
        expense_by_category=expense_by_category,
        income_by_category=income_by_category,
        monthly_trend=sorted_monthly
    )

# --- STATIC FILES ---

static_dir = os.path.join(os.path.dirname(__file__), "static")
os.makedirs(os.path.join(static_dir, "css"), exist_ok=True)
os.makedirs(os.path.join(static_dir, "js"), exist_ok=True)

app.mount("/static", StaticFiles(directory=static_dir), name="static")

@app.get("/")
def read_root():
    index_path = os.path.join(static_dir, "index.html")
    if os.path.exists(index_path):
        return FileResponse(index_path)
    return {"message": "WealthFlow Secured API is running. Build frontend static/index.html to view dashboard."}
