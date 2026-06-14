from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    mongo_url: str = "mongodb://root:example@localhost:27018"
    mongo_db: str = "recommendation"
    rabbitmq_url: str = "amqp://guest:guest@localhost:5672/"
    top_n: int = 5


settings = Settings()
