import uuid

from django.db import models


class ReviewLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business_type = models.CharField(max_length=120)
    star_rating = models.PositiveSmallIntegerField()
    raw_keywords = models.TextField()
    generated_text = models.TextField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.business_type} - {self.star_rating} stars - {self.created_at:%Y-%m-%d %H:%M}"
