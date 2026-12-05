export interface Listing {
  id: string;
  title: string;
  slug: string;
  price: number;
  price_type: 'fixed' | 'negotiable' | 'auction';
  status: 'draft' | 'pending' | 'published' | 'rejected' | 'sold' | 'archived';
  is_featured: boolean;
  views: number;
  primary_image: string | null;
  category_name: string | null;
  category_slug: string | null;
  category_id: number | null;
  province_name: string | null;
  province_id: number | null;
  city_id: number | null;
  city_name: string | null;
  seller_id: string | null;
  seller_name: string | null;
  published_at?: string | null;
  created_at?: string;
  /** Card-facing fields returned by the list/search endpoints. */
  year?: number | null;
  mileage?: number | null;
  photo_count?: number;
  seller_verified?: boolean | null;
  is_dealer?: boolean;
  gearbox?: string | null;
  fuel_type?: string | null;
  color?: string | null;
  body_condition?: string | null;
}

export interface ListingDetail extends Listing {
  description: string;
  renew_count: number;
  rejection_reason: string | null;
  images: ListingImage[];
  attributes: AttributeValue[];
  is_favorited?: boolean;
  expires_at?: string | null;
  vehicle_model_id?: number;
  vehicle_variant_id?: number | null;
  year?: number | null;
  mileage?: number | null;
}

export interface ListingImage {
  id: number;
  url: string;
  thumbnail_url: string | null;
  medium_url: string | null;
  is_primary: boolean;
  sort_order: number;
}

export interface AttributeValue {
  id: number;
  attribute_id: number;
  name: string;
  label: string;
  type: string;
  unit: string | null;
  value: string;
}

export interface Category {
  id: number;
  name: string;
  name_en: string | null;
  slug: string;
  icon: string | null;
  parent_id: number | null;
  children?: Category[];
  sort_order: number;
}

export interface Attribute {
  id: number;
  name: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'boolean' | 'range';
  options?: string[] | null;
  unit?: string | null;
  is_required?: boolean;
  is_filterable?: boolean;
}

export interface Province {
  id: number;
  name: string;
  slug: string;
  cities: City[];
  sort_order: number;
}

export interface City {
  id: number;
  name: string;
}

import type { User } from './user';

export interface Conversation {
  id: number;
  listing?: Listing | null;
  buyer: User;
  seller: User;
  buyer_id?: string | number;
  seller_id?: string | number;
  messages?: Message[];
  last_message?: Message | null;
  last_message_at?: string | null;
  created_at: string;
}

export interface MessageAttachment {
  id: number;
  type: 'image' | 'video' | 'voice' | 'file';
  url: string;
  thumbnail_url?: string | null;
  name?: string;
  size?: number;
  duration?: number;
}

export interface Message {
  id: number;
  conversation_id: string | number;
  sender: User;
  sender_id: string | number;
  body: string;
  attachments?: MessageAttachment[];
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface Article {
  id: number;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  cover_image: string | null;
  category: 'market' | 'guide' | 'regulation' | 'announcement';
  category_label: string;
  author: string;
  tags: string[];
  is_pinned: boolean;
  views: number;
  reading_time: number;
  published_at: string;
  created_at: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  is_read: boolean;
  created_at: string;
}
