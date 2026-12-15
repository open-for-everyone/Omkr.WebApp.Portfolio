import { LocaleNumberPipe } from 'src/app/pipes/locale-format.pipe';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { MaterialModule } from 'src/app/material.module';
import { Observable, of, throwError } from 'rxjs';
import { ContactService } from 'src/app/services/message/contact.service';
import { provideCommonTestServices } from 'src/testing/test-support';

import { ContactComponent } from './contact.component';

describe('ContactComponent', () => {
  let component: ContactComponent;
  let fixture: ComponentFixture<ContactComponent>;
  let submitResult: () => Observable<unknown>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ContactComponent],
      imports: [
        MaterialModule,
        FontAwesomeModule,
        FormsModule,
        ReactiveFormsModule,
        RouterModule,
        TranslatePipe,
        LocaleNumberPipe,
      ],
      providers: [
        provideCommonTestServices(),
        { provide: ContactService, useValue: { submit: () => submitResult() } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    submitResult = () => of({});
    fixture = TestBed.createComponent(ContactComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  function fillValidForm(): void {
    component.form.setValue({
      name: 'Test Visitor',
      email: 'visitor@example.test',
      message: 'Hello, this is a test message.',
    });
  }

  it('keeps the submit button enabled so an invalid submit can explain itself', () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('hi', {
      'Contact.Field.Name': 'नाम',
      'Contact.Error.FieldRequired': '{{field}} आवश्यक है।',
    });
    translate.use('hi');

    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button[type="submit"]');
    expect(button.disabled).toBeFalse();

    button.click();
    fixture.detectChanges();

    expect(component.form.get('name')?.touched).toBeTrue();
    // The screen-reader summary names the field in the visitor's language.
    expect(component.lastErrorSummary).toBe('नाम आवश्यक है।');
    expect(document.activeElement?.getAttribute('formcontrolname')).toBe('name');
  });

  it('replaces the form with a confirmation after a successful send', () => {
    fillValidForm();
    component.submit();
    fixture.detectChanges();

    expect(component.sendState).toBe('sent');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(fixture.nativeElement.querySelector('.form-result')).not.toBeNull();

    component.startOver();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
    expect(component.form.get('message')?.value).toBeFalsy();
  });

  it('shows an inline error with a retry and keeps the message when sending fails', () => {
    submitResult = () => throwError(() => new Error('offline'));
    fillValidForm();
    component.submit();
    fixture.detectChanges();

    expect(component.sendState).toBe('error');
    expect(fixture.nativeElement.querySelector('[role="alert"]')).not.toBeNull();
    expect(component.form.get('message')?.value).toContain('test message');
  });
});
