import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TranslatePipe } from '@ngx-translate/core';
import { LoadingStateComponent } from '../loading-state/loading-state.component';

/** The `changefreq` values the sitemap protocol defines; each has a translation. */
const FREQUENCIES = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);

interface SiteUrl { loc: string; changefreq?: string; priority?: string; }

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: true,
  imports: [CommonModule, LoadingStateComponent, TranslatePipe],
  selector: 'app-sitemap',
  templateUrl: './sitemap.component.html',
  styleUrls: ['./sitemap.component.css']
})
export class SitemapComponent implements OnInit {
  urls: SiteUrl[] = [];
  raw = '';
  loading = true;
  error = false;
  constructor(private http: HttpClient) {}

  /** Translation key for a known frequency; anything else is shown as written in the XML. */
  freqLabel(freq: string): string {
    return FREQUENCIES.has(freq) ? `Sitemap.Freq.${freq}` : freq;
  }

  ngOnInit(): void {
    this.http.get('/sitemap.xml', { responseType: 'text' }).subscribe({
      next: xml => {
        this.raw = xml;
        const parser = new DOMParser();
        const doc = parser.parseFromString(xml, 'application/xml');
        const nodes = Array.from(doc.querySelectorAll('urlset > url'));
        this.urls = nodes.map(n => ({
          loc: n.querySelector('loc')?.textContent || '',
          changefreq: n.querySelector('changefreq')?.textContent || undefined,
          priority: n.querySelector('priority')?.textContent || undefined
        }));
        this.loading = false;
      },
      error: () => {
        this.error = true;
        // The message is translated in the template, so it follows a language switch.
        this.raw = '';
        this.loading = false;
      }
    });
  }
}
