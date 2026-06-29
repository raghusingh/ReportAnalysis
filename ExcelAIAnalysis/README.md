# ExcelAIAnalysis

AI-powered Excel analysis and delivery dashboard assistant.

## Overview

`ExcelAIAnalysis` is a Python backend for an AI-driven delivery dashboard. It supports:

- Uploading Excel workbooks and extracting dashboard data
- Querying raw spreadsheet content with natural language
- Parsing dashboard UI commands into structured actions
- Generating PowerPoint presentations from portfolio data
- User authentication and session-based API access

The service is built with FastAPI, LangChain, LangGraph, and Google Gemini language models.

## Features

- Excel upload endpoint for `.xlsx` / `.xls`
- Dashboard command parsing and validation
- Natural language data chat for spreadsheet analysis
- Database-backed data persistence (PostgreSQL support)
- PPTX generation for account or portfolio summaries

## Requirements

- Python 3.12+
- PostgreSQL (optional, for DB persistence)
- Google Gemini GenAI credentials if using LLM features

## Install

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

> If the repository does not contain `requirements.txt`, use `pip install -e .` to install from `pyproject.toml`.

## Environment

Create a `.env` file at the repository root with any required values.

Example:

```env
GOOGLE_API_KEY=your-google-api-key
DATABASE_URL=postgresql://user:password@localhost:5432/deliveryos
```

## Run the API

```powershell
uvicorn Src.main:app --reload
```

The API will be available at `http://127.0.0.1:8000`.

## API Endpoints

- `POST /api/auth/login` — authenticate and receive `X-Session-Id`
- `POST /api/auth/logout` — invalidate session
- `GET /api/auth/me` — return authenticated user details
- `GET /api/db/status` — database/connectivity status
- `POST /api/upload` — upload Excel workbook
- `GET /api/upload/status` — validate loaded data
- `GET /api/dashboard` — fetch dashboard JSON
- `POST /api/dashboard-command` — send AI dashboard command
- `GET /api/ppt/{account}` — download PPT for an account
- `GET /api/ppt/{account}/{portfolio}` — download PPT for a portfolio
- `POST /api/chat` — free-form natural language data chat
- `GET /health` — health check

## Notes

- Use `X-Session-Id` header for all protected endpoints.
- The project currently uses `gemini-3-flash-preview` in `Src/ai_engine.py`.
- The backend loads Excel data in memory and also attempts best-effort DB upsert.

## Development

- Source package: `Src`
- Main app entrypoint: `Src/main.py`
- AI engine logic: `Src/ai_engine.py`
- Dashboard data builder: `Src/data_builder.py`
- PPT generator: `Src/ppt_builder.py`
- Database helpers: `Src/database.py`
- Authentication: `Src/auth.py`

## License

Add your license information here.
